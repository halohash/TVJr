
"use strict";

const TVJrTV = (() => {
    const ROOT = "..";

    const state = {
        shows: [],
        live: [],
        nexus: [],
        view: "home",
        previousView: "home",
        selectedShow: null,
        hls: null,
        gamepadFrame: null,
        gamepadButtons: {},
        lastAxisMove: 0,
        lastToast: null
    };

    const $ = id => document.getElementById(id);

    const fallback = ROOT + "/placeholder-show.png";
    const showDescription = show => show.description || show.desc || 'No description available.';
    const views = {
        home: "homeView",
        ondemand: "ondemandView",
        live: "liveView",
        nexus: "nexusView",
        search: "searchView"
    };

    const escapeHTML = value => String(value ?? "").replace(
        /[&<>"']/g,
        char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]
    );

    function toast(message) {
        const el = $("toast");

        el.textContent = message;
        el.classList.add("show");

        clearTimeout(state.lastToast);

        state.lastToast = setTimeout(() => {
            el.classList.remove("show");
        }, 2400);
    }

    async function fetchJSON(path) {
        try {
            const response = await fetch(
                ROOT + "/" + path,
                { cache: "no-store" }
            );

            if (!response.ok) {
                throw new Error(response.status);
            }

            return await response.json();
        } catch (error) {
            console.error("TV Jr: Failed to load", path, error);
            return null;
        }
    }

    function normalizeShows(data) {
        const items = Array.isArray(data)
            ? data
            : data?.shows || data?.items || data?.videos || [];

        return items.map((show, index) => ({
            ...show,
            id: String(show.id || "show-" + index),
            title: show.title || show.name || "Untitled Show",
            description: show.description || show.desc || "",
            banner: show.banner || show.poster || fallback,
            episodes: Array.isArray(show.episodes)
                ? show.episodes
                : []
        }));
    }

    function parseM3U(text) {
        const lines = text.split(/\r?\n/);
        const channels = [];

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();

            if (!line.startsWith("#EXTINF:")) continue;

            const attrs = {};

            line.replace(
                /([\w-]+)="([^"]*)"/g,
                (_, key, value) => {
                    attrs[key] = value;
                }
            );

            const name = line.split(",").slice(1).join(",").trim()
                || attrs["tvg-name"]
                || "Unknown Channel";

            let url = "";

            for (let j = i + 1; j < lines.length; j++) {
                const candidate = lines[j].trim();

                if (!candidate) continue;
                if (candidate.startsWith("#")) continue;

                url = candidate;
                i = j;
                break;
            }

            if (!url) continue;

            channels.push({
                id: "live-" + channels.length,
                name,
                logo: attrs["tvg-logo"] || "",
                group: attrs["group-title"] || "Live TV",
                url,
                number: channels.length + 1
            });
        }

        return channels;
    }

    async function loadM3U() {
        try {
            const response = await fetch(`${ROOT}/livetv.m3u`, { cache: 'no-store' })

            if (!response.ok) throw new Error(response.status);

            return parseM3U(await response.text());
        } catch (error) {
            console.error("TV Jr: Live TV unavailable", error);
            return [];
        }
    }

    function seededRandom(seed) {
        let value = 0;

        for (const char of String(seed)) {
            value = (value * 31 + char.charCodeAt(0)) >>> 0;
        }

        return () => {
            value = (value * 1664525 + 1013904223) >>> 0;
            return value / 4294967296;
        };
    }

    function generateNexusSchedule(channel) {
        if (!state.shows.length) return [];

        const random = seededRandom(
            Date.now() + String(channel.seed || channel.id || channel.name)
        );

        const schedule = [];
        let minute = 0;

        while (minute < 1440) {
            const show = state.shows[
                Math.floor(random() * state.shows.length)
            ];

            const episode = show.episodes.length
                ? show.episodes[
                    Math.floor(random() * show.episodes.length)
                ]
                : null;

            const duration = Math.max(
                1,
                Number(episode?.duration || show.duration || 1800) / 60
            );

            schedule.push({
                start: minute,
                duration,
                showId: show.id,
                title: episode?.title || show.title,
                url: episode?.url || show.url || "",
                description: episode?.description || show.description || ""
            });

            minute += duration;
        }

        return schedule;
    }

    function normalizeNexus(data) {
        let channels = Array.isArray(data)
            ? data
            : data?.channels || [];

        if (!channels.length) {
            channels = [
                {
                    id: "nexus-main",
                    name: "Nexus TV",
                    seed: "tvjr-nexus-main",
                    description: "Randomized television"
                }
            ];
        }

        return channels.map((channel, index) => {
            let schedule = Array.isArray(channel.schedule)
                ? channel.schedule
                : [];

            if (!schedule.length) {
                schedule = generateNexusSchedule(channel);
            }

            return {
                ...channel,
                id: String(channel.id || "nexus-" + index),
                name: channel.name || channel.title || "Nexus Channel",
                schedule
            };
        });
    }

    async function load() {
        const [showsData, nexusData] = await Promise.all([
            fetchJSON("/ondemand.json"),
            fetchJSON("/nexus.json")
        ]);

        state.shows = normalizeShows(showsData);
        state.live = await loadM3U();
        state.nexus = normalizeNexus(nexusData);

        renderAll();

        if (!state.shows.length) {
            toast("No On Demand shows were found.");
        }
    }

    function switchView(name) {
        if (!views[name]) return;

        state.view = name;

        Object.entries(views).forEach(([key, id]) => {
            $(id).classList.toggle("active", key === name);
        });

        $("sectionTitle").textContent = {
            home: "Home",
            ondemand: "On Demand",
            live: "Live TV",
            nexus: "Nexus TV",
            search: "Search"
        }[name];

        if (name === "search") {
            setTimeout(() => $("searchInput").focus(), 50);
        } else {
            focusFirst();
        }
    }

    
function focusableElements() {
    const player = $("playerOverlay");
    const detail = $("detailOverlay");

    let root;

    if (!player.hidden) {
        root = player;
    } else if (!detail.hidden) {
        root = detail;
    } else {
        root = document.querySelector(".view.active");
    }

    if (!root) return [];

    return [...root.querySelectorAll(
        "button, input, video, [tabindex]"
    )].filter(el => {
        return !el.disabled &&
            el.getAttribute("tabindex") !== "-1" &&
            el.getClientRects().length > 0;
    });
}


    function focusFirst() {
        const elements = focusableElements();

        if (elements.length) {
            elements[0].focus();
        }
    }

    function moveFocus(direction) {
        const elements = focusableElements();

        if (!elements.length) return;

        const current = document.activeElement;
        const currentRect = current.getBoundingClientRect();

        if (!elements.includes(current)) {
            elements[0].focus();
            return;
        }

        const candidates = elements
            .filter(el => el !== current)
            .map(el => {
                const rect = el.getBoundingClientRect();

                const dx = rect.left + rect.width / 2 -
                    (currentRect.left + currentRect.width / 2);

                const dy = rect.top + rect.height / 2 -
                    (currentRect.top + currentRect.height / 2);

                let primary;
                let secondary;

                if (direction === "left" && dx < -5) {
                    primary = -dx;
                    secondary = Math.abs(dy);
                } else if (direction === "right" && dx > 5) {
                    primary = dx;
                    secondary = Math.abs(dy);
                } else if (direction === "up" && dy < -5) {
                    primary = -dy;
                    secondary = Math.abs(dx);
                } else if (direction === "down" && dy > 5) {
                    primary = dy;
                    secondary = Math.abs(dx);
                } else {
                    return null;
                }

                return {
                    el,
                    score: primary + secondary * 1.7
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.score - b.score);

        if (candidates.length) {
            candidates[0].el.focus();
            candidates[0].el.scrollIntoView({
                block: "nearest",
                inline: "nearest"
            });
        }
    }

    function openShow(show) {
        state.selectedShow = show;

        $("detailPoster").src = show.banner;
        $("detailPoster").onerror = () => {
            $("detailPoster").src = fallback;
        };

        $("detailTitle").textContent = show.title;
        $("detailDescription").textContent =
            show.description || "No description available.";

        $("detailMeta").textContent = [
            show.category,
            show.year,
            show.episodes.length + " episodes"
        ].filter(Boolean).join(" • ");

        const list = $("episodeList");
        list.replaceChildren();

        const episodes = show.episodes.length
            ? show.episodes
            : show.url
                ? [{ title: "Play", url: show.url }]
                : [];

        episodes.forEach((episode, index) => {
            const button = document.createElement("button");

            button.className = "episode-button focusable";
            button.innerHTML = `
                <strong>${escapeHTML(
                    episode.title || "Episode " + (index + 1)
                )}</strong>
                <small>${escapeHTML(
                    episode.description || ""
                )} ${episode.duration
                    ? " • " + formatDuration(episode.duration)
                    : ""
                }</small>
            `;

            button.addEventListener("click", () => {
                $("detailOverlay").hidden = true;

                playMedia(
                    episode.url,
                    episode.title || show.title,
                    episode.description || show.description,
                    "ON DEMAND"
                );
            });

            list.append(button);
        });

        if (!episodes.length) {
            const message = document.createElement("p");
            message.textContent = "No episodes available.";
            list.append(message);
        }

        $("detailOverlay").hidden = false;
        focusFirst();
    }

    function renderShowCard(show) {
        const button = document.createElement("button");
        button.className = "show-card focusable";

        const image = document.createElement("img");
        image.src = show.banner;
        image.alt = show.title;

        image.onerror = () => {
            image.onerror = null;
            image.src = fallback;
        };

        const info = document.createElement("div");
        info.className = "show-info";

        const title = document.createElement("strong");
        title.textContent = show.title;

        const meta = document.createElement("small");
        meta.textContent = show.category ||
            show.episodes.length + " episodes";

        info.append(title, meta);
        button.append(image, info);

        button.addEventListener("click", () => openShow(show));

        return button;
    }

    function renderShows(target, shows) {
        const element = $(target);
        element.replaceChildren();

        shows.forEach(show => {
            element.append(renderShowCard(show));
        });
    }

    function renderChannels(target, channels, isNexus = false) {
        const element = $(target);
        element.replaceChildren();

        channels.forEach((channel, index) => {
            const button = document.createElement("button");

            button.className =
                "channel-card focusable" +
                (isNexus ? " nexus" : "");

            if (isNexus) {
                button.innerHTML = `
                    <span class="channel-number">${String(index + 1).padStart(2, "0")}</span>
                    <span class="channel-copy">
                        <strong>${escapeHTML(channel.name)}</strong>
                        <small>${escapeHTML(
                            channel.description || "Seeded programming"
                        )}</small>
                    </span>
                    <span class="channel-tag">NEXUS</span>
                `;

                button.addEventListener("click", () => {
                    playNexus(channel);
                });
            } else {
                const img = document.createElement("img");

                img.src = channel.logo || "";
                img.alt = "";

                img.onerror = () => {
                    img.style.display = "none";
                };

                const copy = document.createElement("span");
                copy.className = "channel-copy";

                const title = document.createElement("strong");
                title.textContent = channel.name;

                const sub = document.createElement("small");
                sub.textContent = channel.group;

                copy.append(title, sub);

                const number = document.createElement("span");
                number.className = "channel-number";
                number.textContent = String(index + 1).padStart(2, "0");

                const tag = document.createElement("span");
                tag.className = "channel-tag";
                tag.textContent = "LIVE";

                button.append(number, img, copy, tag);

                button.addEventListener("click", () => {
                    playChannel(channel);
                });
            }

            element.append(button);
        });
    }

    function renderAll() {
        renderShows("showGrid", state.shows);
        renderShows("recentShows", state.shows.slice(-8).reverse());

        renderChannels("liveChannels", state.live);
        renderChannels("nexusChannels", state.nexus, true);
    }

    function formatDuration(seconds) {
        seconds = Math.floor(Number(seconds) || 0);

        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor(seconds % 3600 / 60);
        const remaining = seconds % 60;

        if (hours) {
            return hours + ":" +
                String(minutes).padStart(2, "0") + ":" +
                String(remaining).padStart(2, "0");
        }

        return minutes + ":" + String(remaining).padStart(2, "0");
    }

    function stopHls() {
        if (state.hls) {
            state.hls.destroy();
            state.hls = null;
        }
    }

    function playMedia(url, title, description, type, startTime = 0) {
        if (!url) {
            toast("No playable stream URL is available.");
            return;
        }

        const video = $("videoPlayer");

        stopHls();

        video.pause();
        video.removeAttribute("src");
        video.load();

        $("playerTitle").textContent = title || "Now Playing";
        $("playerDescription").textContent = description || "";
        $("playerType").textContent = type || "NOW PLAYING";
        $("playerStatus").textContent = "TV Jr.";

        $("playerOverlay").hidden = false;
        $("detailOverlay").hidden = true;

        const isHls = /\.m3u8($|[?#])/i.test(url);

        if (isHls && !video.canPlayType("application/vnd.apple.mpegurl")) {
            if (window.Hls && Hls.isSupported()) {
                state.hls = new Hls();

                state.hls.loadSource(url);
                state.hls.attachMedia(video);

                state.hls.on(Hls.Events.MANIFEST_PARSED, () => {
                    if (startTime > 0) {
                        video.currentTime = startTime;
                    }

                    video.play().catch(() => {});
                });

                state.hls.on(Hls.Events.ERROR, (_, data) => {
                    if (data.fatal) {
                        toast("Unable to play this stream.");
                    }
                });
            } else {
                toast("HLS is not supported by this browser.");
            }

            return;
        }

        video.src = url;

        video.addEventListener("loadedmetadata", function seek() {
            video.removeEventListener("loadedmetadata", seek);

            if (startTime > 0 && Number.isFinite(video.duration)) {
                video.currentTime = Math.min(
                    startTime,
                    Math.max(0, video.duration - 1)
                );
            }

            video.play().catch(() => {
                toast("Press play to start playback.");
            });
        });
    }

    function playChannel(channel) {
        playMedia(
            channel.url,
            channel.name,
            channel.group || "Live television",
            "LIVE TV"
        );
    }

    function playNexus(channel) {
        if (!channel.schedule?.length) {
            toast("This Nexus channel has no schedule.");
            return;
        }

        const now = new Date();

const secondsOfDay =
    now.getHours() * 3600 +
    now.getMinutes() * 60 +
    now.getSeconds();

const totalDuration = channel.schedule.reduce(
    (sum, item) => sum + Number(item.duration || 30) * 60,
    0
) || 86400;

let cursor = secondsOfDay % totalDuration;
let current = channel.schedule[0];
let offset = 0;

for (const item of channel.schedule) {
    const duration = Number(item.duration || 30) * 60;

    if (cursor < duration) {
        current = item;
        offset = Math.floor(cursor);
        break;
    }

    cursor -= duration;
}

const show = state.shows.find(
    item => item.id === String(current.showId)
);

playMedia(
    current.url || show?.url,
    `${channel.name}: ${current.title}`,
    showDescription(show || {}),
    'NEXUS TV',
    offset
);
    }

    function search(query) {
        const term = query.trim().toLowerCase();

        const results = state.shows.filter(show => {
            if (
                show.title.toLowerCase().includes(term) ||
                show.description.toLowerCase().includes(term) ||
                String(show.category || "").toLowerCase().includes(term)
            ) {
                return true;
            }

            return show.episodes.some(episode =>
                String(episode.title || "").toLowerCase().includes(term)
            );
        });

        renderShows("searchResults", term ? results : []);

        if (term && !results.length) {
            const message = document.createElement("p");
            message.textContent = "No results found.";
            $("searchResults").append(message);
        }
    }

    function back() {
        if (!$("playerOverlay").hidden) {
            const video = $("videoPlayer");

            video.pause();
            video.removeAttribute("src");
            video.load();

            stopHls();

            $("playerOverlay").hidden = true;

            if (state.selectedShow) {
                $("detailOverlay").hidden = false;
                focusFirst();
            } else {
                switchView(state.view);
            }

            return;
        }

        if (!$("detailOverlay").hidden) {
            $("detailOverlay").hidden = true;
            state.selectedShow = null;
            switchView(state.view);
            return;
        }

        if (state.view !== "home") {
            switchView("home");
            return;
        }
    }

    function activateAction(action) {
        switch (action) {
            case "home":
                switchView("home");
                break;

            case "ondemand":
                switchView("ondemand");
                break;

            case "live":
                switchView("live");
                break;

            case "nexus":
                switchView("nexus");
                break;

            case "search":
                switchView("search");
                break;

            case "back":
                back();
                break;
        }
    }

    function activateFocused() {
        const element = document.activeElement;

        if (element && typeof element.click === "function") {
            element.click();
        }
    }

    function handleKey(event) {
        const key = event.key;

        const backKeys = [
            "Escape",
            "Backspace",
            "BrowserBack",
            "GoBack"
        ];

        if (backKeys.includes(key)) {
            event.preventDefault();
            back();
            return;
        }

        if (key === "ArrowLeft" ||
            key === "ArrowRight" ||
            key === "ArrowUp" ||
            key === "ArrowDown") {

            if (
    document.activeElement === $("searchInput") &&
    ["ArrowLeft", "ArrowRight", "ArrowUp"].includes(event.key)
) {
    return;
}

            event.preventDefault();

            moveFocus({
                ArrowLeft: "left",
                ArrowRight: "right",
                ArrowUp: "up",
                ArrowDown: "down"
            }[key]);

            return;
        }

        if (
            key === "Enter" ||
            key === " " ||
            key === "Select" ||
            key === "NumpadEnter"
        ) {
            if (
                document.activeElement === $("searchInput") &&
                key === "Enter"
            ) {
                return;
            }

            event.preventDefault();
            activateFocused();
        }
    }

    function handleGamepad() {
        const pads = navigator.getGamepads
            ? navigator.getGamepads()
            : [];

        const pad = [...pads].find(Boolean);

        if (!pad) {
            state.gamepadFrame = requestAnimationFrame(handleGamepad);
            return;
        }

        const buttons = pad.buttons;

        const pressed = index =>
            Boolean(buttons[index]?.pressed);

        const justPressed = index => {
            const current = pressed(index);
            const previous = state.gamepadButtons[index] || false;

            state.gamepadButtons[index] = current;

            return current && !previous;
        };

        if (justPressed(0)) {
            activateFocused();
        }

        if (justPressed(1) || justPressed(6)) {
            back();
        }

        if (justPressed(9)) {
            switchView("home");
        }

        const now = performance.now();

        if (now - state.lastAxisMove > 180) {
            let direction = null;

            if (justPressed(14) || pad.axes[0] < -0.65) {
                direction = "left";
            } else if (justPressed(15) || pad.axes[0] > 0.65) {
                direction = "right";
            } else if (justPressed(12) || pad.axes[1] < -0.65) {
                direction = "up";
            } else if (justPressed(13) || pad.axes[1] > 0.65) {
                direction = "down";
            }

            if (direction) {
                moveFocus(direction);
                state.lastAxisMove = now;
            }
        }

        state.gamepadFrame = requestAnimationFrame(handleGamepad);
    }

    function init() {
        document.addEventListener("keydown", handleKey);

        document.addEventListener("click", event => {
            const button = event.target.closest("[data-action]");

            if (button) {
                activateAction(button.dataset.action);
            }
        });

        $("searchInput").addEventListener("input", event => {
            search(event.target.value);
        });

        window.addEventListener("gamepadconnected", () => {
            toast("Game controller connected.");
        });

        window.addEventListener("gamepaddisconnected", () => {
            toast("Game controller disconnected.");
        });

        window.addEventListener("contextmenu", event => {
            event.preventDefault();
        });

        load();

        state.gamepadFrame = requestAnimationFrame(handleGamepad);
    }

    return {
        init,
        back,
        switchView,
        playNexus,
        playChannel
    };
})();

TVJrTV.init();
