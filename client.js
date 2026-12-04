'use strict';

const TVJr = (() => {
  const state = { shows: [], live: [], nexus: [], currentView: 'home', currentShow: null, currentChannel: null, hls: null, progress: JSON.parse(localStorage.getItem('tvjr-progress') || '{}') };
  const $ = id => document.getElementById(id);
  const fallback = '/placeholder-show.png';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const imageFor = show => show.banner || show.poster || fallback;
  const showTitle = show => show.title || show.name || 'Untitled Show';
  const showDescription = show => show.description || show.desc || 'No description available.';
  const toast = message => { const el = $('toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2400); };

  async function getJSON(path, fallbackValue) {
    try { const response = await fetch(path, { cache: 'no-store' }); if (!response.ok) throw new Error(response.status); return await response.json(); }
    catch (error) { return fallbackValue; }
  }

  async function loadM3U() {
    try {
      const response = await fetch('/livetv.m3u', { cache: 'no-store' });
      if (!response.ok) throw new Error('M3U unavailable');
      const lines = (await response.text()).split(/\r?\n/);
      const channels = [];
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('#EXTINF:')) {
          const info = lines[i];
          const url = lines.slice(i + 1).find(line => line.trim() && !line.startsWith('#'));
          if (!url) continue;
          const attrs = {};
          info.replace(/([\w-]+)="([^"]*)"/g, (_, key, value) => (attrs[key] = value));
          channels.push({ name: info.split(',').slice(1).join(',').trim() || attrs['tvg-name'] || 'Channel', logo: attrs['tvg-logo'] || '', group: attrs['group-title'] || 'Live TV', url: url.trim(), number: channels.length + 1 });
        }
      }
      return channels;
    } catch (error) { return []; }
  }

  function normalizeShows(data) { return (Array.isArray(data) ? data : data.shows || []).map((show, index) => ({ ...show, id: String(show.id || `show-${index}`), title: showTitle(show), banner: show.banner || show.poster || fallback, episodes: Array.isArray(show.episodes) ? show.episodes : [] })); }

  function seededRandom(seed) {
    if (!seed && seed !== 0) {
        seed = new Date().toISOString().slice(0, 10).split('-').reverse().join('-');
    } 
    let value = 0;
    for (let i = 0; i < String(seed).length; i++) value = (value * 31 + String(seed).charCodeAt(i)) >>> 0;
    return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296; };
  }

  function generateNexus(shows, existing) {
  if (!shows.length) return [];

  const channels = Array.isArray(existing) && existing.length
    ? existing
    : [
        { id: 'nexus-mix', name: 'Nexus Mix', description: 'Randomized programming' },
        { id: 'nexus-classics', name: 'Nexus Classics', description: 'Randomized programming' }
      ];

  return channels.map((channel, index) => {
    const random = seededRandom(Date.now() + String(channel.id || index));

    const ordered = [...shows].sort(() => random() - 0.5);
    let minute = 0;
    const schedule = [];

    while (minute < 24 * 60) {
      const show = ordered[Math.floor(random() * ordered.length)];

      const episode = show.episodes.length
        ? show.episodes[Math.floor(random() * show.episodes.length)]
        : null;

      const duration = Math.max(
        1,
        Number((episode && episode.duration) || show.duration || 1800) / 60
      );

      schedule.push({
        start: minute,
        duration,
        showId: show.id,
        title: episode?.title || show.title,
        url: episode?.url || show.url || ''
      });

      minute += duration;
    }

    return {
      ...channel,
      schedule
    };
  });
}

  function posterCard(show) {
    const card = document.createElement('article'); card.className = 'poster-card';
    const img = document.createElement('img'); img.src = imageFor(show); img.alt = showTitle(show); img.onerror = () => { img.onerror = null; img.src = fallback; };
    const title = document.createElement('h3'); title.textContent = showTitle(show);
    const meta = document.createElement('p'); meta.textContent = show.category || show.year || `${show.episodes.length} episodes`;
    card.append(img, title, meta); card.addEventListener('click', () => openShow(show)); return card;
  }

  function renderPosters(target, shows) { const el = $(target); el.replaceChildren(); shows.forEach(show => el.appendChild(posterCard(show))); }

  function channelRow(channel, index, nexus = false) {
    const row = document.createElement('button'); row.className = 'channel-row';
    const number = document.createElement('span'); number.className = 'channel-number'; number.textContent = String(index + 1).padStart(2, '0');
    const copy = document.createElement('span'); const name = document.createElement('strong'); name.textContent = channel.name || channel.title || `Channel ${index + 1}`;
    const sub = document.createElement('small'); sub.textContent = channel.group || (nexus ? 'Nexus TV • Seeded schedule' : 'Live television'); copy.append(name, sub);
    const live = document.createElement('span'); live.className = 'channel-live'; live.textContent = nexus ? 'NEXUS' : 'LIVE'; row.append(number, copy, live);
    row.addEventListener('click', () => nexus ? playNexus(channel) : playChannel(channel)); return row;
  }

  function renderChannels() {
    ['homeChannels', 'liveChannels'].forEach(id => { const el = $(id); el.replaceChildren(); state.live.forEach((channel, i) => el.appendChild(channelRow(channel, i))); });
    const nexus = $('nexusChannels'); nexus.replaceChildren(); state.nexus.forEach((channel, i) => {
      const card = document.createElement('article'); card.className = 'nexus-card';
      const heading = document.createElement('h3'); heading.textContent = channel.name;
      const desc = document.createElement('p'); desc.textContent = channel.description || `Seed: ${channel.seed || channel.id}`;
      const play = document.createElement('button'); play.className = 'text-button'; play.textContent = 'WATCH CHANNEL ›'; play.addEventListener('click', () => playNexus(channel));
      card.append(heading, desc, play);
      (channel.schedule || []).slice(0, 4).forEach(item => { const line = document.createElement('div'); line.className = 'schedule-item'; const time = document.createElement('time'); time.textContent = formatDuration(item.start); const title = document.createElement('span'); title.textContent = item.title || 'Program'; line.append(time, title); card.append(line); });
      nexus.append(card);
    });
  }

  function formatDuration(seconds) {
  seconds = Math.floor(Number(seconds) || 0);

  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  return `${m}:${String(s).padStart(2, '0')}`;
}
  function openShow(show) {
    state.currentShow = show; $('detailPoster').src = imageFor(show); $('detailPoster').onerror = () => { $('detailPoster').src = fallback; };
    $('detailTitle').textContent = showTitle(show); $('detailDescription').textContent = showDescription(show); $('detailMeta').textContent = [show.category, show.year].filter(Boolean).join(' • ') || 'ON DEMAND';
    const list = $('episodeList'); list.replaceChildren();
    const episodes = show.episodes.length ? show.episodes : (show.url ? [{ title: 'Play', url: show.url }] : []);
    episodes.forEach((episode, index) => { const button = document.createElement('button'); button.className = 'episode-button'; button.textContent = episode.title || `Episode ${index + 1}`; const small = document.createElement('small'); small.textContent = [episode.description, episode.duration ? formatDuration(episode.duration) : ''].filter(Boolean).join(' • '); button.append(small); button.addEventListener('click', () => { $('detailModal').hidden = true; playMedia(episode.url, episode.title || show.title, showDescription(show), 'ON DEMAND'); }); list.append(button); });
    if (!episodes.length) { const note = document.createElement('p'); note.textContent = 'No playable episodes have been added yet.'; list.append(note); }
    $('detailModal').hidden = false;
  }

  function stopHls() { if (state.hls) { state.hls.destroy(); state.hls = null; } }
  function playMedia(url, title, description, type, startTime = 0) {
    if (!url) { toast('This program does not have a stream URL.'); return; }
    const video = $('videoPlayer'); stopHls(); video.pause(); video.removeAttribute('src'); video.load();
    $('playerTitle').textContent = title || 'Now playing'; $('playerDescription').textContent = description || ''; $('playerType').textContent = type;
    $('nowPlaying').textContent = 'NOW PLAYING'; showView('live');
    const isHls = /\.m3u8($|\?)/i.test(url);
    if (isHls && !video.canPlayType('application/vnd.apple.mpegurl')) {
      if (window.Hls && Hls.isSupported()) { state.hls = new Hls(); state.hls.loadSource(url); state.hls.attachMedia(video); state.hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {})); }
      else { const script = document.createElement('script'); script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js'; script.onload = () => { if (window.Hls && Hls.isSupported()) { state.hls = new Hls(); state.hls.loadSource(url); state.hls.attachMedia(video); state.hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => {})); } else toast('HLS playback is not supported by this browser.'); }; document.head.append(script); }
    } else { video.src = url;

video.addEventListener('loadedmetadata', function seek() {
  video.removeEventListener('loadedmetadata', seek);

  if (startTime > 0 && Number.isFinite(video.duration)) {
    video.currentTime = Math.min(startTime, Math.max(0, video.duration - 1));
  }

  video.play().catch(() => toast('Press play to start this stream.'));
}); }
  }
  function playChannel(channel) { state.currentChannel = channel; document.querySelectorAll('.channel-row').forEach(row => row.classList.remove('selected')); playMedia(channel.url, channel.name, channel.group || 'Live television', 'LIVE TV'); }

function playNexus(channel) {
  if (!channel.schedule?.length) {
    toast('This Nexus channel has no schedule.');
    return;
  }

  const now = Date.now();
  const secondsOfDay = (
    now.getHours() * 3600 +
    now.getMinutes() * 60 +
    now.getSeconds()
  );

  const totalDuration = channel.schedule.reduce(
    (sum, item) => sum + Number(item.duration || 30) * 60,
    0
  ) || 86400;

  let cursor = secondsOfDay % totalDuration;
  let current = channel.schedule[0];

  for (const item of channel.schedule) {
    const duration = Number(item.duration || 30) * 60;

    if (cursor < duration) {
      current = item;
      break;
    }

    cursor -= duration;
  }

  const show = state.shows.find(item => item.id === current.showId);

  playMedia(
    current.url || show?.url,
    `${channel.name}: ${current.title}`,
    show ? showDescription(show) : channel.description,
    'NEXUS TV',
    Math.floor(cursor)
  );

  if (!current.url && !show?.url) {
    toast('This scheduled item has no playable episode URL.');
  }
}

  function showView(view) {
    state.currentView = view; document.querySelectorAll('.view').forEach(el => el.classList.toggle('active', el.id === `view-${view}`));
    document.querySelectorAll('.nav-item').forEach(el => el.classList.toggle('active', el.dataset.view === view)); $('sidebar').classList.remove('open');
  }

  function bindUI() {
    document.querySelectorAll('.nav-item').forEach(button => button.addEventListener('click', () => showView(button.dataset.view)));
    document.querySelectorAll('[data-goto]').forEach(button => button.addEventListener('click', () => showView(button.dataset.goto)));
    $('menuButton').addEventListener('click', () => $('sidebar').classList.toggle('open'));
    $('closeDetail').addEventListener('click', () => $('detailModal').hidden = true);
    $('detailModal').addEventListener('click', event => { if (event.target === $('detailModal')) $('detailModal').hidden = true; });
    $('stopButton').addEventListener('click', () => { stopHls(); $('videoPlayer').pause(); $('videoPlayer').removeAttribute('src'); $('videoPlayer').load(); $('nowPlaying').textContent = 'READY'; $('playerTitle').textContent = 'Select a channel or show'; });
    $('searchButton').addEventListener('click', () => { $('searchOverlay').hidden = false; $('searchInput').focus(); });
    $('closeSearch').addEventListener('click', () => $('searchOverlay').hidden = true);
    $('searchInput').addEventListener('input', event => {
      const query = event.target.value.trim().toLowerCase(); const results = $('searchResults'); results.replaceChildren(); if (!query) return;
      state.shows.filter(show => `${show.title} ${showDescription(show)} ${show.category || ''}`.toLowerCase().includes(query)).forEach(show => results.append(posterCard(show)));
      state.live.filter(channel => channel.name.toLowerCase().includes(query)).forEach(channel => results.append(channelRow(channel, state.live.indexOf(channel))));
    });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') { $('detailModal').hidden = true; $('searchOverlay').hidden = true; $('sidebar').classList.remove('open'); } });
  }

  async function init() {
    bindUI();
    const [showsData, nexusData, live] = await Promise.all([getJSON('/ondemand.json', { shows: [] }), getJSON('/nexus.json', []), loadM3U()]);
    state.shows = normalizeShows(showsData); state.live = live; state.nexus = generateNexus(state.shows, nexusData.channels || nexusData);
    renderPosters('homeShows', state.shows.slice(0, 8)); renderPosters('allShows', state.shows); renderPosters('recentShows', [...state.shows].reverse());
    const continueShows = state.shows.filter(show => state.progress[show.id]); renderPosters('continueGrid', continueShows);
    $('showCount').textContent = `${state.shows.length} SHOW${state.shows.length === 1 ? '' : 'S'}`; renderChannels();
    if (!state.shows.length) $('homeShows').innerHTML = '<p class="muted">No shows found. Add shows with the On Demand Builder.</p>';
    if (!state.live.length) $('liveChannels').innerHTML = '<p class="muted" style="padding:16px">No live channels found in livetv.m3u.</p>';
  }
  return { init };
})();

TVJr.init();
