# TV Jr.

TV Jr. is a responsive On Demand and Live TV web app inspired by Android 4.4 `Theme.Holo.Dark`. It runs as a static website and reads its library and channel lists from JSON and M3U files.

## Files

- `index.html` — TV Jr. application
- `client.css` — desktop and mobile Holo Dark styling
- `client.js` — library, M3U, player, search, and Nexus schedule logic
- `builder.html` — visual On Demand JSON builder
- `ondemand.json` — On Demand show and episode library
- `livetv.m3u` — Live TV playlist
- `nexus.json` — static fallback Nexus channel data
- `functions/nexus.json.js` — optional Cloudflare Pages Function that dynamically builds `/nexus.json` from `/ondemand.json`
- `logo.png` — horizontal TV Jr. logo (176 × 62)
- `mobilelogo.png` — square app logo (256 × 256)
- `placeholder-show.png` — fallback 9:16 show artwork

## Run it

Upload the files to the root of a static web host, or run a local HTTP server in this directory. Do not open `index.html` directly with `file://`; browsers restrict `fetch()` in that mode.

Open `/index.html` for TV Jr. and `/builder.html` to edit the On Demand library.

## On Demand format

`ondemand.json` accepts either an array of show objects or an object containing a `shows` array:

```json
{
  "version": 1,
  "shows": [
    {
      "id": "show-id",
      "title": "Show Name",
      "description": "Show description",
      "category": "Drama",
      "year": "2026",
      "banner": "/shows/show-poster.jpg",
      "episodes": [
        {
          "id": "episode-id",
          "title": "Episode 1",
          "description": "Episode description",
          "url": "/media/episode-1.mp4",
          "duration": 30
        }
      ]
    }
  ]
}
```

`banner` should point to a portrait 9:16 image. If it is empty or missing, the app uses `/placeholder-show.png`. Episode `url` values should be browser-playable media URLs, usually MP4 or HLS (`.m3u8`).

## Live TV format

`livetv.m3u` uses standard extended M3U entries:

```m3u
#EXTM3U
#EXTINF:-1 tvg-name="Channel Name" tvg-logo="/logos/channel.png" group-title="News",Channel Name
https://example.com/live/channel.m3u8
```

Each `#EXTINF` entry is followed by its stream URL. HLS playback uses native browser support when available and loads hls.js as a fallback where supported. Playback depends on the stream allowing browser access (CORS) and being in a browser-compatible format.

## Nexus TV

Nexus is a seed-generated linear channel. A channel entry contains an ID, name, seed, description, and a `schedule` array. Each schedule entry has a start minute, duration in minutes, `showId`, title, and optional episode URL.

The app can generate a deterministic fallback schedule from `ondemand.json` when `nexus.json` has no channels. The Builder's **Generate Nexus.json** button exports a schedule file based on the current show list. Re-export it after changing the On Demand library if you want a saved schedule matching the updated library.

For Cloudflare Pages, the included `functions/nexus.json.js` serves `/nexus.json` dynamically. It reads `/ondemand.json`, uses each show’s episodes to build seeded daily schedules, and returns `{ "version": 1, "channels": [...] }`. Deploy the `functions` directory alongside the static files. On hosts without serverless functions, the client creates a fallback schedule in the browser; use the Builder to export a static `nexus.json` when you want a saved schedule.

## Notes

- The sample playlist and sample episode are demonstrations; replace them with streams you have permission to distribute.
- This is a frontend player, not a media hosting service or DRM bypass tool.
- Use HTTPS for production media sources and hosting.
