// NAME: Image Opener
// AUTHOR: NightMortal
// DESCRIPTION: Access album art, artist photos, and more with right-click context menus.
// VERSION: 2.0.0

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

    async function waitForSpicetify() {
        const deadline = Date.now() + STARTUP_TIMEOUT;
        while (!ready()) {
            if (Date.now() > deadline) {
                console.error("[Image Opener] Spicetify API not available, extension stopped.");
                return false;
            }
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return true;
    }

    if (!(await waitForSpicetify())) return;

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

    function bestImage(images) {
        if (!Array.isArray(images) || images.length === 0) return null;
        const best = images.reduce((winner, image) => {
            if (!image?.url) return winner;
            if (!winner) return image;
            return (image.width ?? 0) > (winner.width ?? 0) ? image : winner;
        }, null);
        return best?.url ?? null;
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

    async function getAlbumArtUrl(uri) {
        const parsed = parseUri(uri);
        if (!parsed) return null;
        if (parsed.type !== "track" && parsed.type !== "album") return null;
        if (albumArtCache.has(parsed.id)) return albumArtCache.get(parsed.id);

        try {
            const albumId =
                parsed.type === "album"
                    ? parsed.id
                    : (await Spicetify.CosmosAsync.get(`${API}/tracks/${parsed.id}`))?.album?.id;
            if (!albumId) return null;

            const album = await Spicetify.CosmosAsync.get(`${API}/albums/${albumId}`);
            const url = bestImage(album?.images);
            if (url) albumArtCache.set(parsed.id, url);
            return url;
        } catch (error) {
            console.error("[Image Opener] Could not fetch album art:", error);
            return null;
        }
    }

    async function getArtistProfilePicture(artistId) {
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
        const fromMetadata =
            metadata.image_xlarge_url || metadata.image_large_url || metadata.image_url || null;
        return (fromMetadata && fromMetadata !== "-" ? fromMetadata : null) ?? bestImage(track.images);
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
    z-index: 10000;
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

        document.body.appendChild(menu);

        const rect = menu.getBoundingClientRect();
        const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
        const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;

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
        try {
            const value = window.getComputedStyle(element)?.backgroundImage ?? "";
            const match = value.match(/url\(["']?(.*?)["']?\)/);
            return match?.[1] ?? null;
        } catch {
            return null;
        }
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
        const result = { picture: null, banner: null };

        const pictureElement = document.querySelector(".main-entityHeader-image");
        if (pictureElement?.src) result.picture = pictureElement.src;
        if (!result.picture) {
            const container = document.querySelector(
                ".main-entityHeader-imageContainerNew, .main-entityHeader-imageContainer"
            );
            const image = container?.querySelector("img[src]");
            if (image) result.picture = image.src;
            else result.picture = backgroundUrl(container);
        }

        const root =
            document.querySelector(ARTIST_HEADER_ROOT) ?? document.querySelector(".main-view-container");
        if (root) {
            let widest = null;
            for (const image of root.querySelectorAll("img[src]")) {
                const { width, height } = elementSize(image);
                if (!width) continue;
                if (height && width / height < 1.5) continue;
                if (!widest || width > widest.width) widest = { width, url: image.src };
            }
            result.banner = widest?.url ?? null;

            if (!result.banner) {
                const candidates = root.querySelectorAll(
                    '[style*="background-image"], .main-entityHeader-background'
                );
                let best = 0;
                for (const element of candidates) {
                    const url = backgroundUrl(element);
                    const { width } = elementSize(element);
                    if (!url) continue;
                    if (!result.banner || width > best) {
                        result.banner = url;
                        best = width;
                    }
                }
            }
        }

        if (result.banner && result.banner === result.picture) result.banner = null;
        return result;
    }

    let headerCache = { artistId: null, picture: null, banner: null, at: 0 };

    function currentArtistId() {
        const parsed = parseUri(window.location.pathname);
        return parsed && parsed.type === "artist" ? parsed.id : null;
    }

    function artistPageImages(artistId) {
        if (artistId !== headerCache.artistId || Date.now() - headerCache.at > 2000) {
            headerCache = { ...headerImages(), artistId, at: Date.now() };
        }
        return { picture: headerCache.picture, banner: headerCache.banner };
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

        const headerArt = target.closest(ARTIST_HEADER_ART);
        if (!headerArt) return;

        const artistId = currentArtistId();
        if (!artistId) return;

        const { picture, banner } = artistPageImages(artistId);
        const items = artistActions(artistId, picture, banner);
        if (!items.length) return;

        event.preventDefault();
        event.stopPropagation();
        openPopup(event.clientX, event.clientY, items);
    }

    document.addEventListener("contextmenu", onContextMenu, true);

    function onPageChange() {
        headerCache = { artistId: null, picture: null, banner: null, at: 0 };
        closePopup();
    }

    try {
        Spicetify.Platform?.History?.listen?.(() => onPageChange());
    } catch (error) {
        console.error("[Image Opener] History listener not available:", error);
    }

    let lastPath = window.location.pathname;
    setInterval(() => {
        if (window.location.pathname === lastPath) return;
        lastPath = window.location.pathname;
        onPageChange();
    }, 1000);
})();
