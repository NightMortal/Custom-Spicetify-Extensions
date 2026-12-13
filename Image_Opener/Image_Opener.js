// NAME: Image Opener
// AUTHOR: NightMortal
// DESCRIPTION: Right-click menus for album art, artist pictures, artist gallery photos, and the now playing bar cover.
// VERSION: 2.1.0

(async () => {
    const API = "https://api.spotify.com/v1";
    const STARTUP_TIMEOUT = 10000;

    // Cover art in the now playing bar. Both bar class names exist in current builds.
    const PLAYER_COVER = [
        ".main-nowPlayingBar-container .cover-art-image",
        ".main-nowPlayingBar-nowPlayingBar .cover-art-image",
        ".main-nowPlayingBar-container .cover-art",
        ".main-nowPlayingBar-nowPlayingBar .cover-art",
    ].join(", ");

    // Artist header artwork: current class names first, older ones as fallback.
    const ARTIST_HEADER_ROOT = ".main-entityHeader-container";
    const ARTIST_HEADER_ART = [
        ".main-entityHeader-image",
        ".main-entityHeader-imageContainerNew",
        ".main-entityHeader-imageContainer",
        ".main-entityHeader-background",
    ].join(", ");

    const STYLE_ID = "image-opener-styles";

    function ready() {
        return !!(Spicetify?.ContextMenu?.SubMenu && Spicetify?.Player && Spicetify?.CosmosAsync);
    }

    // The client can be slow on a cold start, so keep waiting. Report once if
    // it takes long, instead of giving up.
    async function waitForSpicetify() {
        const warnAt = Date.now() + STARTUP_TIMEOUT;
        let warned = false;
        while (!ready()) {
            if (!warned && Date.now() > warnAt) {
                warned = true;
                console.warn("[Image Opener] Spicetify API is slow to load; still waiting.");
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    }

    await waitForSpicetify();

    function notify(message, isError = false) {
        try {
            Spicetify.showNotification?.(message, isError);
        } catch (error) {
            console.error("[Image Opener]", message, error);
        }
    }

    // "spotify:track:ID", "https://open.spotify.com/track/ID" and "/track/ID"
    function parseUri(value) {
        if (!value) return null;
        const text = String(value).trim();
        let match = text.match(/^spotify:([a-z]+):([A-Za-z0-9]+)/);
        if (!match) match = text.match(/\/([a-z]+)\/([A-Za-z0-9]+)(?:[?#]|$)/);
        if (!match) return null;
        return { type: match[1], id: match[2] };
    }

    // Player metadata and artist data give `spotify:image:<id>`, not a URL.
    function toImageUrl(value) {
        if (!value) return null;
        const text = String(value).trim();
        if (!text || text === "-") return null;
        const imageId = text.match(/^spotify:image:([A-Za-z0-9]+)/);
        if (imageId) return `https://i.scdn.co/image/${imageId[1]}`;
        return /^https?:\/\//.test(text) ? text : null;
    }

    function bestImage(images) {
        if (!Array.isArray(images) || images.length === 0) return null;
        const best = images.reduce((winner, image) => {
            if (!image?.url) return winner;
            if (!winner) return image;
            return (image.width ?? 0) > (winner.width ?? 0) ? image : winner;
        }, null);
        return toImageUrl(best?.url);
    }

    function openUrl(url) {
        window.open(url, "_blank", "noopener,noreferrer");
    }

    async function copyText(text) {
        try {
            if (Spicetify.Platform?.ClipboardAPI?.copy) {
                await Spicetify.Platform.ClipboardAPI.copy(text);
                return true;
            }
        } catch (error) {
            console.error("[Image Opener] ClipboardAPI copy failed:", error);
        }

        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        } catch (error) {
            console.error("[Image Opener] navigator.clipboard failed:", error);
        }

        try {
            const area = document.createElement("textarea");
            area.value = text;
            area.setAttribute("readonly", "");
            area.style.position = "fixed";
            area.style.top = "-1000px";
            area.style.opacity = "0";
            document.body.appendChild(area);
            area.select();
            const copied = document.execCommand?.("copy") ?? false;
            area.remove();
            return copied;
        } catch (error) {
            console.error("[Image Opener] copy fallback failed:", error);
            return false;
        }
    }

    const albumArtCache = new Map();

    // An album picture URL holds its size: `ab67616d` + 8 hex characters + the
    // image id. The 640px code answers for every album picture, so a small cover
    // from the page gives the full size picture.
    const ALBUM_ART_SIZE_640 = "0000b273";

    function upgradeAlbumArt(url) {
        if (!url) return null;
        const text = String(url);
        const match = text.match(/^(https:\/\/[^/]+\/image\/ab67616d)[0-9a-f]{8}([0-9a-f]+)$/);
        return match ? `${match[1]}${ALBUM_ART_SIZE_640}${match[2]}` : text;
    }

    // The picture the user right-clicked. The Web API can fail in the desktop
    // client, but the page always paints the cover art.
    let lastClickedArt = { url: null, at: 0 };

    function coverArtIn(element) {
        if (!element?.querySelectorAll) return null;
        let node = element;
        for (let depth = 0; node && depth < 6; depth++) {
            const images = Array.from(node.querySelectorAll("img[src]")).filter((image) =>
                /scdn\.co\/image\//.test(image.src)
            );
            // A container with many pictures is not one row or card: stop.
            if (images.length > 1) return null;
            if (images.length === 1) return images[0].src;
            node = node.parentElement;
        }
        return null;
    }

    // The same album or track on the open page: climb from its link to the first
    // container that holds exactly one picture.
    function pageCoverArt(id) {
        for (const kind of ["track", "album"]) {
            for (const link of document.querySelectorAll(`a[href*="/${kind}/${id}"]`)) {
                let node = link;
                for (let depth = 0; node && depth < 8; depth++) {
                    const images = Array.from(node.querySelectorAll("img[src]")).filter((image) =>
                        /scdn\.co\/image\//.test(image.src)
                    );
                    if (images.length > 1) break;
                    if (images.length === 1) return images[0].src;
                    node = node.parentElement;
                }
            }
        }

        const route = parseUri(currentRoute());
        if (route?.id === id) return headerPicture();
        return null;
    }

    // The picture in the header of the open album or track page. It can be an
    // <img> or a CSS background.
    function headerPicture() {
        const element = document.querySelector(".main-entityHeader-image");
        if (!element) return null;
        if (element.tagName === "IMG") return toImageUrl(element.src);
        return toImageUrl(element.querySelector("img[src]")?.src) ?? backgroundUrl(element);
    }

    async function getAlbumArtUrl(uri) {
        const parsed = parseUri(uri);
        if (!parsed) return null;
        if (parsed.type !== "track" && parsed.type !== "album") return null;
        if (albumArtCache.has(parsed.id)) return albumArtCache.get(parsed.id);

        const remember = (url) => {
            const full = upgradeAlbumArt(url);
            if (full) albumArtCache.set(parsed.id, full);
            return full;
        };

        // 1. The picture that was right-clicked.
        if (lastClickedArt.url && Date.now() - lastClickedArt.at < 30000) {
            const url = remember(lastClickedArt.url);
            if (url) return url;
        }

        // 2. The same item on the open page.
        const onPage = pageCoverArt(parsed.id);
        if (onPage) {
            const url = remember(onPage);
            if (url) return url;
        }

        // 3. The player, when this track is the playing one.
        const playing = currentTrack();
        if (parsed.type === "track" && parseUri(playing?.uri)?.id === parsed.id) {
            const url = remember(currentAlbumArtUrl());
            if (url) return url;
        }

        // 4. The Web API. It can fail in the desktop client, so it comes last.
        try {
            const albumId =
                parsed.type === "album"
                    ? parsed.id
                    : (await Spicetify.CosmosAsync.get(`${API}/tracks/${parsed.id}`))?.album?.id;
            if (!albumId) return null;

            const album = await Spicetify.CosmosAsync.get(`${API}/albums/${albumId}`);
            const url = remember(bestImage(album?.images));
            if (!url) console.warn("[Image Opener] Album art is not on the page and the API has no image.");
            return url;
        } catch (error) {
            console.error("[Image Opener] Could not fetch album art:", error);
            return null;
        }
    }

    const artistImageCache = new Map();

    function largestSourceUrl(sources) {
        if (!Array.isArray(sources) || sources.length === 0) return null;
        const best = sources.reduce((winner, source) => {
            if (!source?.url) return winner;
            if (!winner) return source;
            const area = (source.width ?? 0) * (source.height ?? 0);
            return area > (winner.width ?? 0) * (winner.height ?? 0) ? source : winner;
        }, null);
        return toImageUrl(best?.url);
    }

    // The client's own GraphQL answer. It has the artist picture at full size,
    // also on pages that paint only a banner. The Web API has no artist image.
    async function artistFromGraphQL(artistId) {
        if (artistImageCache.has(artistId)) return artistImageCache.get(artistId);
        const definition = Spicetify.GraphQL?.Definitions?.queryArtistOverview;
        if (!definition || !Spicetify.GraphQL?.Request) return null;

        try {
            const result = await Spicetify.GraphQL.Request(definition, {
                uri: `spotify:artist:${artistId}`,
                locale: "",
                includePrerelease: true,
            });
            const visuals = result?.data?.artistUnion?.visuals ?? null;
            const images = {
                picture: largestSourceUrl(visuals?.avatarImage?.sources),
                banner: largestSourceUrl(visuals?.headerImage?.sources),
            };
            if (images.picture || images.banner) artistImageCache.set(artistId, images);
            return images;
        } catch (error) {
            console.warn("[Image Opener] Artist GraphQL call failed:", String(error?.message ?? error));
            return null;
        }
    }

    async function getArtistProfilePicture(artistId) {
        const fromClient = await artistFromGraphQL(artistId);
        if (fromClient?.picture) return fromClient.picture;

        try {
            const artist = await Spicetify.CosmosAsync.get(`${API}/artists/${artistId}`);
            return bestImage(artist?.images);
        } catch (error) {
            console.error("[Image Opener] Could not fetch artist picture:", error);
            return null;
        }
    }

    // Current player state: `item` in current builds, `track` in old ones.
    function currentTrack() {
        const data = Spicetify.Player?.data;
        return data?.item ?? data?.track ?? null;
    }

    function currentAlbumArtUrl() {
        const track = currentTrack();
        if (!track) return null;
        const metadata = track.metadata ?? {};
        return upgradeAlbumArt(
            toImageUrl(metadata.image_xlarge_url) ??
                toImageUrl(metadata.image_large_url) ??
                toImageUrl(metadata.image_url) ??
                bestImage(track.images)
        );
    }

    // ---------------------------------------------------------------- popup menu

    let popup = null;
    let popupCleanup = null;

    function closePopup() {
        if (popupCleanup) {
            popupCleanup();
            popupCleanup = null;
        }
        if (popup) {
            try {
                if (popup.matches?.(":popover-open")) popup.hidePopover?.();
            } catch {
                /* it can be closed already */
            }
            popup.remove();
            popup = null;
        }
    }

    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement("style");
        style.id = STYLE_ID;
        style.textContent = `
.image-opener-menu {
    position: fixed;
    inset: auto;
    margin: 0;
    border: 0;
    /* Above the client's own overlays, such as the artist About view. */
    z-index: 2147483647;
    min-width: 190px;
    padding: 4px;
    border-radius: 4px;
    background-color: var(--spice-card, #282828);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    color: var(--spice-text, #ffffff);
    font-family: var(--font-family, "Helvetica Neue", Helvetica, Arial, sans-serif);
    font-size: 14px;
    line-height: 1.4;
}
.image-opener-menu-item {
    display: block;
    width: 100%;
    padding: 10px 12px;
    border: 0;
    border-radius: 2px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
}
.image-opener-menu-item:hover,
.image-opener-menu-item:focus-visible {
    background-color: rgba(255, 255, 255, 0.1);
    outline: none;
}`;
        document.head.appendChild(style);
    }

    function openPopup(x, y, items) {
        closePopup();
        if (!items.length) return;
        injectStyles();

        const menu = document.createElement("div");
        menu.className = "image-opener-menu";
        menu.setAttribute("role", "menu");
        // The top layer wins over the client's own overlays and dialogs.
        menu.setAttribute("popover", "manual");

        for (const item of items) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "image-opener-menu-item";
            button.setAttribute("role", "menuitem");
            button.textContent = item.label;
            button.addEventListener("click", (event) => {
                event.preventDefault();
                event.stopPropagation();
                closePopup();
                Promise.resolve()
                    .then(item.action)
                    .catch((error) => console.error("[Image Opener] menu action failed:", error));
            });
            menu.appendChild(button);
        }

        // An open modal dialog makes the rest of the page inert, so the menu has
        // to live inside it to take clicks.
        const dialog = document.querySelector("dialog[open]");
        (dialog ?? document.body).appendChild(menu);
        if (dialog) dialog.addEventListener("close", () => closePopup(), { once: true });

        try {
            menu.showPopover?.();
        } catch (error) {
            console.warn("[Image Opener] Top layer not available:", String(error?.message ?? error));
        }

        const rect = menu.getBoundingClientRect();
        const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
        const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;

        // A positioned or transformed parent shifts the menu: correct the offset.
        const placed = menu.getBoundingClientRect();
        const offsetX = placed.left - left;
        const offsetY = placed.top - top;
        if (offsetX || offsetY) {
            menu.style.left = `${left - offsetX}px`;
            menu.style.top = `${top - offsetY}px`;
        }

        const onPointerDown = (event) => {
            if (!menu.contains(event.target)) closePopup();
        };
        const onKeyDown = (event) => {
            if (event.key === "Escape") closePopup();
        };
        const onScroll = () => closePopup();

        document.addEventListener("pointerdown", onPointerDown, true);
        document.addEventListener("mousedown", onPointerDown, true);
        document.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("scroll", onScroll, true);
        window.addEventListener("resize", onScroll);

        popup = menu;
        popupCleanup = () => {
            document.removeEventListener("pointerdown", onPointerDown, true);
            document.removeEventListener("mousedown", onPointerDown, true);
            document.removeEventListener("keydown", onKeyDown, true);
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", onScroll);
        };
    }

    function albumArtActions(uri, knownUrl) {
        const pending = knownUrl
            ? Promise.resolve(knownUrl)
            : getAlbumArtUrl(uri).then((url) => url ?? null);

        const resolve = async () => {
            const url = await pending;
            if (!url) notify("Album art not found.", true);
            return url;
        };

        return [
            {
                label: "Open Image",
                action: async () => {
                    const url = await resolve();
                    if (url) openUrl(url);
                },
            },
            {
                label: "Copy URL",
                action: async () => {
                    const url = await resolve();
                    if (url && (await copyText(url))) notify("Album art URL copied to clipboard");
                    else if (url) notify("Failed to copy.", true);
                },
            },
        ];
    }

    // --------------------------------------------------------- artist page images

    function backgroundUrl(element) {
        if (!element) return null;
        // Computed style first. The inline style covers browsers that do not
        // resolve it, and the About card sets its photo there.
        const values = [];
        try {
            values.push(window.getComputedStyle(element)?.backgroundImage ?? "");
        } catch {
            /* keep the inline style */
        }
        values.push(element.style?.backgroundImage ?? "");

        for (const value of values) {
            const match = String(value).match(/url\(["']?(.*?)["']?\)/);
            const url = match?.[1] ?? null;
            // A generated gradient SVG is not a banner image.
            if (url && !url.startsWith("data:")) return url;
        }
        return null;
    }

    function elementImageUrl(element) {
        return element.tagName === "IMG" ? toImageUrl(element.src) : backgroundUrl(element);
    }

    // A right-click counts for the banner when the target or a close ancestor
    // paints it, whatever element the page put the image on. The header often
    // covers the banner, so the boxes under the pointer count too.
    function isBannerTarget(event, banner, bannerElement) {
        if (!banner) return false;

        let under = [];
        try {
            under = document.elementsFromPoint?.(event.clientX, event.clientY) ?? [];
        } catch {
            under = [];
        }

        for (const start of [event.target, ...under]) {
            let node = start;
            for (let depth = 0; node && depth < 4; depth++) {
                if (elementImageUrl(node) === banner) return true;
                node = node.parentElement;
            }
        }

        // The artist header sits on top of the banner: the pointer is inside the
        // banner box and inside that header.
        if (bannerElement) {
            const rect = bannerElement.getBoundingClientRect();
            const insideBanner =
                event.clientX >= rect.left &&
                event.clientX <= rect.right &&
                event.clientY >= rect.top &&
                event.clientY <= rect.bottom;
            if (insideBanner && !!event.target.closest?.(ARTIST_HEADER_ROOT)) return true;
        }
        return false;
    }

    function elementSize(element) {
        const width =
            element.naturalWidth ||
            Number(element.getAttribute?.("width")) ||
            element.clientWidth ||
            Number(element.style?.width?.replace("px", "")) ||
            0;
        const height =
            element.naturalHeight ||
            Number(element.getAttribute?.("height")) ||
            element.clientHeight ||
            Number(element.style?.height?.replace("px", "")) ||
            0;
        return { width, height };
    }

    // Profile picture and banner of the artist header on the open page.
    function headerImages() {
        const result = { picture: null, banner: null, bannerElement: null };

        result.picture = toImageUrl(document.querySelector(".main-entityHeader-image")?.src);
        if (!result.picture) {
            const container = document.querySelector(
                ".main-entityHeader-imageContainerNew, .main-entityHeader-imageContainer"
            );
            result.picture =
                toImageUrl(container?.querySelector("img[src]")?.src) ?? backgroundUrl(container);
        }

        const root =
            document.querySelector(".main-view-container") ?? document.querySelector(ARTIST_HEADER_ROOT);
        const banner = root ? pickBanner(findHeaderImages(root), result.picture) : null;
        result.banner = banner?.url ?? null;
        result.bannerElement = banner?.element ?? null;

        if (result.banner && result.banner === result.picture) {
            result.banner = null;
            result.bannerElement = null;
        }
        return result;
    }

    // Every image on the open artist page: real <img> tags and CSS backgrounds.
    function findHeaderImages(root) {
        const found = [];
        let budget = 2500;
        for (const element of root.querySelectorAll("img[src], div")) {
            if (--budget < 0) break;
            const url =
                element.tagName === "IMG" ? toImageUrl(element.src) : backgroundUrl(element);
            // The client's own .webp placeholders are not artist banners.
            if (!url || url.includes("xpui.app.spotify.com")) continue;
            const { width, height } = elementSize(element);
            if (!width) continue;
            found.push({ url, width, height, area: width * height, element });
        }
        return found;
    }

    function pickBanner(found, picture) {
        const usable = found.filter((candidate) => candidate.url !== picture);
        // Artist header images use the ab676186 size prefix.
        const headerSized = usable
            .filter((candidate) => candidate.url.includes("/image/ab676186"))
            .sort((a, b) => b.area - a.area);
        if (headerSized.length) return headerSized[0];

        const wide = usable
            .filter(
                (candidate) =>
                    candidate.width >= 320 &&
                    (!candidate.height || candidate.width / candidate.height >= 1.5)
            )
            .sort((a, b) => b.area - a.area);
        return wide[0] ?? null;
    }

    let headerCache = { artistId: null, picture: null, banner: null, bannerElement: null, at: 0 };

    // The desktop client keeps window.location at /index.html; the real route
    // lives in Spicetify's history.
    function currentRoute() {
        return Spicetify.Platform?.History?.location?.pathname ?? window.location.pathname;
    }

    function currentArtistId() {
        const parsed = parseUri(currentRoute());
        return parsed && parsed.type === "artist" ? parsed.id : null;
    }

    function artistPageImages(artistId) {
        if (artistId !== headerCache.artistId || Date.now() - headerCache.at > 2000) {
            headerCache = { ...headerImages(), artistId, at: Date.now() };
        }
        return headerCache;
    }

    // Banner of the artist that belongs to this URI, only when that artist's page is open.
    function bannerForArtist(uri) {
        const parsed = parseUri(uri);
        if (!parsed || parsed.type !== "artist") return null;
        if (parsed.id !== currentArtistId()) return null;
        return artistPageImages(parsed.id).banner;
    }

    function artistActions(artistId, pictureUrl, bannerUrl) {
        const items = [
            {
                label: "Open Profile Picture",
                action: async () => {
                    const url = pictureUrl ?? (await getArtistProfilePicture(artistId));
                    if (url) openUrl(url);
                    else notify("Profile picture not found.", true);
                },
            },
            {
                label: "Copy Profile Picture URL",
                action: async () => {
                    const url = pictureUrl ?? (await getArtistProfilePicture(artistId));
                    if (!url) return notify("Profile picture not found.", true);
                    if (await copyText(url)) notify("Profile picture URL copied to clipboard");
                    else notify("Failed to copy.", true);
                },
            },
        ];

        if (bannerUrl) {
            items.push(
                {
                    label: "Open Banner Image",
                    action: () => openUrl(bannerUrl),
                },
                {
                    label: "Copy Banner URL",
                    action: async () => {
                        if (await copyText(bannerUrl)) notify("Banner URL copied to clipboard");
                        else notify("Failed to copy.", true);
                    },
                }
            );
        }

        return items;
    }

    // ------------------------------------------------------------ artist gallery

    // Artist photos use the ab676167 picture id, in the About card and in the
    // photo carousel. The carousel asks for 640px; 1000px is the largest size.
    const GALLERY_PHOTO = "ab676167";
    const GALLERY_SIZE_640 = "0000ecd4";
    const GALLERY_SIZE_1000 = "00001217";

    function upgradeGalleryPhoto(url) {
        if (!url) return null;
        const text = String(url);
        const match = text.match(/^(https:\/\/[^/]+\/image\/ab676167)([0-9a-f]{8})([0-9a-f]+)$/);
        if (!match || match[2] !== GALLERY_SIZE_640) return text;
        return `${match[1]}${GALLERY_SIZE_1000}${match[3]}`;
    }

    function galleryPhotoIn(target) {
        let node = target;
        for (let depth = 0; node && depth < 8; depth++) {
            const url = elementImageUrl(node);
            if (url?.includes(GALLERY_PHOTO)) return upgradeGalleryPhoto(url);
            node = node.parentElement;
        }
        return null;
    }

    function photoActions(url) {
        return [
            { label: "Open Photo", action: () => openUrl(url) },
            {
                label: "Copy Photo URL",
                action: async () => {
                    if (await copyText(url)) notify("Photo URL copied to clipboard");
                    else notify("Failed to copy.", true);
                },
            },
        ];
    }

    // ------------------------------------------------------------- Spicetify menus

    function isTrackOrAlbum(uris) {
        const parsed = parseUri(uris?.[0]);
        return !!parsed && (parsed.type === "track" || parsed.type === "album");
    }

    function isArtist(uris) {
        const parsed = parseUri(uris?.[0]);
        return !!parsed && parsed.type === "artist";
    }

    const albumMenu = new Spicetify.ContextMenu.SubMenu(
        "Album Art",
        [
            new Spicetify.ContextMenu.Item(
                "Open Image",
                async (uris) => {
                    const url = await getAlbumArtUrl(uris?.[0]);
                    if (url) openUrl(url);
                    else notify("Album art not found.", true);
                },
                isTrackOrAlbum
            ),
            new Spicetify.ContextMenu.Item(
                "Copy URL",
                async (uris) => {
                    const url = await getAlbumArtUrl(uris?.[0]);
                    if (!url) return notify("Album art not found.", true);
                    if (await copyText(url)) notify("Album art URL copied to clipboard");
                    else notify("Failed to copy.", true);
                },
                isTrackOrAlbum
            ),
        ],
        isTrackOrAlbum
    );
    albumMenu.register();

    const artistMenu = new Spicetify.ContextMenu.SubMenu(
        "Artist Images",
        [
            new Spicetify.ContextMenu.Item(
                "Open Profile Picture",
                async (uris) => {
                    const parsed = parseUri(uris?.[0]);
                    if (!parsed) return;
                    const url = await getArtistProfilePicture(parsed.id);
                    if (url) openUrl(url);
                    else notify("Profile picture not found.", true);
                },
                isArtist
            ),
            new Spicetify.ContextMenu.Item(
                "Copy Profile Picture URL",
                async (uris) => {
                    const parsed = parseUri(uris?.[0]);
                    if (!parsed) return;
                    const url = await getArtistProfilePicture(parsed.id);
                    if (!url) return notify("Profile picture not found.", true);
                    if (await copyText(url)) notify("Profile picture URL copied to clipboard");
                    else notify("Failed to copy.", true);
                },
                isArtist
            ),
            new Spicetify.ContextMenu.Item(
                "Open Banner Image",
                (uris) => openUrl(bannerForArtist(uris?.[0])),
                (uris) => isArtist(uris) && !!bannerForArtist(uris?.[0])
            ),
            new Spicetify.ContextMenu.Item(
                "Copy Banner URL",
                async (uris) => {
                    const banner = bannerForArtist(uris?.[0]);
                    if (!banner) return notify("Banner image not found.", true);
                    if (await copyText(banner)) notify("Banner URL copied to clipboard");
                    else notify("Failed to copy.", true);
                },
                (uris) => isArtist(uris) && !!bannerForArtist(uris?.[0])
            ),
        ],
        isArtist
    );
    artistMenu.register();

    // ------------------------------------------------------- right-click surfaces

    function onContextMenu(event) {
        const target = event.target;
        if (!target?.closest) return;

        // Remember the cover art under the pointer for the menu that opens.
        lastClickedArt = { url: coverArtIn(target), at: Date.now() };

        const cover = target.closest(PLAYER_COVER);
        if (cover) {
            const trackUri = currentTrack()?.uri ?? null;
            const knownUrl = currentAlbumArtUrl();
            if (!trackUri && !knownUrl) {
                event.preventDefault();
                notify("No track is playing.", true);
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            openPopup(event.clientX, event.clientY, albumArtActions(trackUri, knownUrl));
            return;
        }

        // A photo of the artist gallery: the About card or the photo carousel.
        const photo = galleryPhotoIn(target);
        if (photo) {
            event.preventDefault();
            event.stopPropagation();
            openPopup(event.clientX, event.clientY, photoActions(photo));
            return;
        }

        const artistId = currentArtistId();
        if (!artistId) return;

        // Warm the picture up, so a click on the menu answers at once.
        artistFromGraphQL(artistId);

        // Banner-only artist pages have no picture element: the banner background
        // itself is the only thing to right-click.
        const { picture, banner, bannerElement } = artistPageImages(artistId);
        const onPicture = !!target.closest(ARTIST_HEADER_ART);
        if (!onPicture && !isBannerTarget(event, banner, bannerElement)) return;

        const items = artistActions(artistId, picture, banner);
        if (!items.length) return;

        event.preventDefault();
        event.stopPropagation();
        openPopup(event.clientX, event.clientY, items);
    }

    document.addEventListener("contextmenu", onContextMenu, true);

    function onPageChange() {
        headerCache = { artistId: null, picture: null, banner: null, bannerElement: null, at: 0 };
        closePopup();
    }

    try {
        Spicetify.Platform?.History?.listen?.(() => onPageChange());
    } catch (error) {
        console.error("[Image Opener] History listener not available:", error);
    }

    let lastPath = currentRoute();
    setInterval(() => {
        const route = currentRoute();
        if (route === lastPath) return;
        lastPath = route;
        onPageChange();
    }, 1000);
})();
