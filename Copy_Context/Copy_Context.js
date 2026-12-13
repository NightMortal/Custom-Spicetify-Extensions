// NAME: Copy Context
// AUTHOR: NightMortal
// DESCRIPTION: Right-click menus that copy the name of a song, artist, album, playlist, show or episode to the clipboard.
// VERSION: 1.0.1
//
// No dependencies. Does not change playback.

(function CopyContext() {
  "use strict";

  const VERSION = "1.0.1";

  if (window.__copyContext) return;
  if (!window.Spicetify) {
    setTimeout(CopyContext, 250);
    return;
  }
  const S = Spicetify;
  if (!S.ContextMenu || !S.URI || !S.Platform || !S.Platform.ClipboardAPI) {
    setTimeout(CopyContext, 250);
    return;
  }

  const ICON =
    '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">' +
    '<path d="M5 1a2 2 0 0 0-2 2v1H2.5A1.5 1.5 0 0 0 1 5.5v8A1.5 1.5 0 0 0 2.5 15h7A1.5 1.5 0 0 0 11 13.5V12h.5A1.5 1.5 0 0 0 13 10.5v-8A1.5 1.5 0 0 0 11.5 1H5zm0 1.5h6a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-.5.5H5a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5z"/>' +
    "</svg>";

  const SUPPORTED = new Set(["track", "album", "artist", "playlist", "episode", "show", "local"]);
  const cache = new Map();

  function typeOf(uri) {
    if (typeof uri !== "string" || !uri.startsWith("spotify:")) return "";
    try {
      // Spicetify reports some entities as "playlist-v2", "artist-v2", ...
      return String(S.URI.fromString(uri).type || "").replace(/-v2$/, "");
    } catch (e) {
      return "";
    }
  }

  function idOf(uri) {
    return uri.split(":")[2] || "";
  }

  function openLink(uri) {
    const type = typeOf(uri);
    if (!type || type === "local") return "";
    return "https://open.spotify.com/" + type + "/" + idOf(uri);
  }

  function timeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
    ]);
  }

  function gql(name, vars) {
    const def = S.GraphQL && S.GraphQL.Definitions && S.GraphQL.Definitions[name];
    if (!def) return Promise.reject(new Error("missing GraphQL definition " + name));
    return S.GraphQL.Request(def, vars);
  }

  function names(items, getter) {
    const out = [];
    for (const item of items || []) {
      const name = getter(item);
      if (name) out.push(name);
    }
    return out;
  }

  function playerTrack(uri) {
    const item = S.Player && S.Player.data && S.Player.data.item;
    const meta = item && item.metadata;
    if (!meta || meta.requested_uri !== uri) return null;
    return {
      kind: "track",
      title: meta.title || "",
      artists: meta.artist_name ? [meta.artist_name] : [],
      album: meta.album_title || "",
      albumUri: meta.album_uri || "",
      link: openLink(uri),
    };
  }

  async function fetchTrack(uri) {
    const res = await timeout(gql("getTrack", { uri }), 10000);
    const t = res && res.data && res.data.trackUnion;
    if (!t) throw new Error("no track data");
    const artists = names(t.firstArtist && t.firstArtist.items, (a) => a.profile && a.profile.name).concat(
      names(t.otherArtists && t.otherArtists.items, (a) => a.profile && a.profile.name)
    );
    return {
      kind: "track",
      title: t.name || "",
      artists,
      album: (t.albumOfTrack && t.albumOfTrack.name) || "",
      albumUri: (t.albumOfTrack && t.albumOfTrack.uri) || "",
      year: t.albumOfTrack && t.albumOfTrack.date && t.albumOfTrack.date.year,
      durationMs: t.duration && t.duration.totalMilliseconds,
      link: openLink(uri),
    };
  }

  async function fetchAlbum(uri) {
    const res = await timeout(gql("getAlbum", { uri, offset: 0, limit: 1 }), 10000);
    const a = res && res.data && res.data.albumUnion;
    if (!a) throw new Error("no album data");
    return {
      kind: "album",
      title: a.name || "",
      artists: names(a.artists && a.artists.items, (x) => x.profile && x.profile.name),
      album: "",
      year: a.date && a.date.year,
      link: openLink(uri),
    };
  }

  async function fetchArtist(uri) {
    const res = await timeout(
      gql("queryArtistOverview", { uri, locale: "", includePrerelease: true }),
      10000
    );
    const a = res && res.data && res.data.artistUnion;
    if (!a) throw new Error("no artist data");
    return {
      kind: "artist",
      title: (a.profile && a.profile.name) || "",
      artists: [],
      album: "",
      link: openLink(uri),
    };
  }

  async function fetchPlaylist(uri) {
    const api = S.Platform.PlaylistAPI;
    let meta = {};
    // Right after startup the playlist store can answer with a stub. Ask the
    // metadata endpoint first, then retry getPlaylist while the name is missing.
    if (typeof api.getMetadata === "function") {
      try {
        const direct = await timeout(api.getMetadata(uri), 8000);
        if (direct && direct.name) meta = direct;
      } catch (e) {
        /* fall through to getPlaylist */
      }
    }
    for (let attempt = 0; attempt < 4 && !meta.name; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 400));
      const res = await timeout(api.getPlaylist(uri), 10000);
      meta = (res && res.metadata) || res || meta;
    }
    return {
      kind: "playlist",
      title: meta.name || "",
      artists: [],
      album: "",
      owner: (meta.owner && (meta.owner.displayName || meta.owner.username)) || "",
      link: openLink(uri),
    };
  }

  async function fetchEpisode(uri) {
    const res = await timeout(gql("getEpisodeName", { uri }), 10000);
    const e = res && res.data && res.data.episodeUnionV2;
    if (!e) throw new Error("no episode data");
    return {
      kind: "episode",
      title: e.name || "",
      artists: [],
      album: "",
      link: openLink(uri),
    };
  }

  async function fetchShow(uri) {
    const res = await timeout(gql("getPodcastOrBookName", { uri }), 10000);
    const p = res && res.data && res.data.podcastUnionV2;
    if (!p) throw new Error("no show data");
    return {
      kind: "show",
      title: p.name || "",
      artists: [],
      album: "",
      link: openLink(uri),
    };
  }

  function fetchLocal(uri) {
    const parsed = S.URI.fromString(uri);
    return {
      kind: "local",
      title: parsed.track || "",
      artists: parsed.artist ? [parsed.artist] : [],
      album: parsed.album || "",
      durationMs: parsed.duration ? parsed.duration * 1000 : undefined,
      link: "",
    };
  }

  async function resolve(uri) {
    if (cache.has(uri)) return cache.get(uri);
    const type = typeOf(uri);
    let data;
    try {
      if (type === "track") data = playerTrack(uri) || (await fetchTrack(uri));
      else if (type === "album") data = await fetchAlbum(uri);
      else if (type === "artist") data = await fetchArtist(uri);
      else if (type === "playlist") data = await fetchPlaylist(uri);
      else if (type === "episode") data = await fetchEpisode(uri);
      else if (type === "show") data = await fetchShow(uri);
      else if (type === "local") data = fetchLocal(uri);
      else data = { kind: type || "unknown", title: "", artists: [], album: "", link: openLink(uri) };
    } catch (err) {
      if (type === "track" && S.Player && S.Player.data && S.Player.data.item) {
        data = playerTrack(uri);
      }
      if (!data) throw err;
    }
    // Cache only useful results: an early empty answer must not stick for 5 minutes.
    if (data && data.title) {
      cache.set(uri, data);
      setTimeout(() => cache.delete(uri), 5 * 60 * 1000);
    }
    return data;
  }

  function formatDuration(ms) {
    if (!ms) return "";
    const total = Math.round(ms / 1000);
    return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
  }

  function buildText(field, data) {
    const artists = data.artists || [];
    switch (field) {
      case "title":
        return data.title || "";
      case "artists":
        return artists.join(", ");
      case "album":
        return data.album || "";
      case "artistSong":
        return [artists.join(", "), data.title].filter(Boolean).join(" - ");
      case "details": {
        const lines = [];
        if (data.kind === "track") {
          if (data.title) lines.push("Song: " + data.title);
          if (artists.length) lines.push("Artist: " + artists.join(", "));
          if (data.album) lines.push("Album: " + data.album);
          if (data.durationMs) lines.push("Duration: " + formatDuration(data.durationMs));
        } else if (data.kind === "album") {
          if (data.title) lines.push("Album: " + data.title);
          if (artists.length) lines.push("Artist: " + artists.join(", "));
          if (data.year) lines.push("Year: " + data.year);
        } else if (data.kind === "artist") {
          if (data.title) lines.push("Artist: " + data.title);
        } else if (data.kind === "playlist") {
          if (data.title) lines.push("Playlist: " + data.title);
          if (data.owner) lines.push("Owner: " + data.owner);
        } else if (data.kind === "episode") {
          if (data.title) lines.push("Episode: " + data.title);
        } else if (data.kind === "show") {
          if (data.title) lines.push("Show: " + data.title);
        } else if (data.title) {
          lines.push(data.title);
        }
        if (data.link) lines.push("Link: " + data.link);
        return lines.join("\n");
      }
      default:
        return data.title || "";
    }
  }

  function notify(text, isError) {
    try {
      S.showNotification(text, !!isError);
    } catch (e) {
      /* notification is optional */
    }
  }

  function preview(text) {
    const oneLine = text.replace(/\s+/g, " ").trim();
    return oneLine.length > 48 ? oneLine.slice(0, 45) + "..." : oneLine;
  }

  async function copyText(text) {
    if (!text) {
      notify("Nothing to copy", true);
      return false;
    }
    try {
      await S.Platform.ClipboardAPI.copy(text);
    } catch (e) {
      try {
        await navigator.clipboard.writeText(text);
      } catch (e2) {
        notify("Could not write to clipboard", true);
        return false;
      }
    }
    notify("Copied: " + preview(text));
    return true;
  }

  async function run(field, uris) {
    const list = Array.isArray(uris) ? uris.filter(Boolean) : [];
    if (!list.length) {
      notify("Nothing to copy", true);
      return false;
    }
    try {
      if (field === "names" && list.length > 1) {
        const all = await Promise.all(
          list.map((uri) =>
            resolve(uri)
              .then((d) => d.title)
              .catch(() => "")
          )
        );
        return await copyText(all.filter(Boolean).join("\n"));
      }
      if (field === "details" && list.length > 1) {
        const all = await Promise.all(
          list.map((uri) =>
            resolve(uri)
              .then((d) => buildText("details", d))
              .catch(() => "")
          )
        );
        return await copyText(all.filter(Boolean).join("\n\n"));
      }
      const data = await resolve(list[0]);
      return await copyText(buildText(field, data));
    } catch (e) {
      notify("Could not read this item", true);
      return false;
    }
  }

  function single(type) {
    return (uris) => Array.isArray(uris) && uris.length === 1 && typeOf(uris[0]) === type;
  }

  function item(label, field, shouldAdd) {
    return new S.ContextMenu.Item(label, (uris) => run(field, uris), shouldAdd, ICON);
  }

  const isTrack = single("track");
  const isAlbum = single("album");
  const isArtist = single("artist");
  const isPlaylist = single("playlist");
  const isEpisode = single("episode");
  const isShow = single("show");
  const isMulti = (uris) => Array.isArray(uris) && uris.length > 1;
  const allSupported = (uris) =>
    Array.isArray(uris) && uris.length > 0 && uris.every((uri) => SUPPORTED.has(typeOf(uri)));

  const subItems = [
    item("Song name", "title", isTrack),
    item("Artists", "artists", isTrack),
    item("Album", "album", isTrack),
    item("Artist - Song", "artistSong", isTrack),
    item("Artist name", "title", isArtist),
    item("Album name", "title", isAlbum),
    item("Album artists", "artists", isAlbum),
    item("Playlist name", "title", isPlaylist),
    item("Episode name", "title", isEpisode),
    item("Show name", "title", isShow),
    item("All names", "names", isMulti),
    item("All details", "details", allSupported),
  ];

  const menu = [];
  const quick = item("Copy artist and song", "artistSong", isTrack);
  quick.register();
  menu.push(quick);

  const subMenu = new S.ContextMenu.SubMenu("Copy", subItems, () => true, false);
  subMenu.register();
  menu.push(subMenu);

  window.__copyContext = {
    version: VERSION,
    menu,
    typeOf,
    resolve,
    clearCache: () => cache.clear(),
    buildText,
    run,
    copyText,
  };
})();
