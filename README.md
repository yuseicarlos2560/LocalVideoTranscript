# Local Voice Transcript

A local YouTube study workspace for Mandarin learning. It combines playlist navigation, resumable video playback, per-character pinyin, synthetic speech, and editable parent/child notes stored as local JSON files.

## Features

- Playlist and video sidebar with active selections and a collapsible layout.
- YouTube player with native captions and playback-speed controls.
- Automatic resume positions saved to `videos.json`.
- Collapsible transcript panel.
- Parent and child notes with:
  - Per-character, tone-marked pinyin.
  - Mandarin text-to-speech playback.
  - Inline creation and double-click editing.
  - Parent-note drag-and-drop reordering.
  - Add and delete controls.
- Explicit note saving to `notes/<YouTubeID>.json`.
- Responsive desktop/mobile layouts and reduced-motion support.

The transcript is currently a UI placeholder. The app does not fetch or download YouTube transcripts.

## Requirements

- Python 3.10 or newer; the backend uses only the Python standard library.
- A modern browser with the YouTube IFrame API support.
- An internet connection for YouTube, Google Fonts, and the `pinyin-pro` CDN.
- A Mandarin voice installed in the browser or operating system for note playback.

No package installation or build step is required.

## Run the app

From the project directory:

```bash
python3 server.py
```

Open [http://localhost:8000](http://localhost:8000).

To use another port:

```bash
python3 server.py 8877
```

Stop the server with `Ctrl+C`.

Use the supplied server rather than opening `index.html` directly or using `python3 -m http.server`. The custom server is required for JSON writes, and YouTube embeds may reject playback from `file://` pages.

## Using the workspace

### Playlists and videos

- Select a playlist to open its first video.
- Select a video to open it within its playlist.
- Use the sidebar arrow to collapse or reopen the navigation.
- Playlist and video selections are represented by `playlist` and `video` URL parameters, so a selected view can be bookmarked.

Playback progress is saved every five seconds during playback, when playback is paused or ends, before video navigation, and when leaving the page. The next visit cues the video at its saved position without automatically playing it.

Captions depend on whether the selected YouTube video provides them. Playback speed is available under **Settings → Playback speed** in the native player.

### Notes

- Click a circular **+** between parent notes to insert a parent note there.
- Click the toolbar **+** to append a parent note.
- Click the **+** at the bottom of a parent card to add a child note.
- Double-click any parent or child note to edit it inline.
- Press **Enter** or click outside to finish editing.
- Press **Escape** to cancel.
- Drag parent cards to reorder them.
- Hover over a parent card and click **X** to delete it and its children.
- Click the save icon to write the current order and contents to the JSON notes file.

Empty child notes and empty childless parent notes are deleted. A parent with children cannot be left empty; its previous text is restored and a warning is shown.

Note changes are not saved to disk until the save button is clicked. Playback positions are saved automatically.

## JSON data

### `videos.json`

The database contains playlists, their videos, durations, and resume metadata:

```json
{
  "playlists": [
    {
      "id": "PLAd4xZMMaDxyeNxx1GK7gR7jW_O4aAkwL",
      "title": "Playlist title",
      "url": "https://www.youtube.com/playlist?list=PLAd4xZMMaDxyeNxx1GK7gR7jW_O4aAkwL",
      "videos": [
        {
          "id": "pbeoM6esGx4",
          "title": "Video title",
          "url": "https://www.youtube.com/watch?v=pbeoM6esGx4",
          "theme": "Mandarin",
          "notes": {},
          "duration": "1:35:23",
          "lastWatchedPosition": 0,
          "lastWatchedAt": null
        }
      ]
    }
  ]
}
```

`lastWatchedPosition` is stored in seconds. `lastWatchedAt` is an ISO 8601 UTC timestamp after progress has been saved. A playlist ID can be a YouTube playlist ID or a custom local ID. Video IDs must be valid 11-character YouTube IDs for backend saving.

The video-level `notes` property is retained in the database format, but the application loads working notes from the separate `notes/` directory.

### `notes/<YouTubeID>.json`

Each video has its own notes file. Missing files are treated as empty notes and created on the first successful save.

```json
{
  "notes": {
    "parent_note_1": {
      "content": "行为",
      "child_notes": [
        "我的行为",
        "他的行为"
      ]
    }
  }
}
```

Parent-note object order and child-note array order are preserved when saving.

If an older browser-saved state exists in `localStorage`, it is loaded for migration. The next successful save writes that state to the JSON file and removes the browser copy. Subsequent loads use the JSON file directly.

## Backend endpoints

- `PUT /api/notes/<videoId>` accepts a complete notes object and atomically writes the corresponding notes file.
- `PUT /api/videos/<videoId>/progress` accepts `{ "currentTime": 123 }` and updates that video in `videos.json`.

The backend validates note contents and playback positions, rejects empty notes, and serves the application from `127.0.0.1` so it is not exposed to other devices by default.

## Project structure

```text
LocalVoiceTranscript/
├── index.html       # Application markup and external scripts
├── styles.css       # Visual system, responsive layouts, and transitions
├── script.js        # Playback, sidebar, pinyin, speech, and note interactions
├── server.py        # Static server and JSON persistence endpoints
├── videos.json      # Playlist, video, duration, and resume database
└── notes/           # One JSON notes file per YouTube video
```
