let activeEdit = null;
let currentVideo = null;
let youtubePlayer = null;
let progressTimer = null;
let lastSavedPosition = 0;

function formatPlaybackTime(seconds) {
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const remainingSeconds = wholeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

async function savePlaybackPosition(keepalive = false) {
  if (!currentVideo || !youtubePlayer || typeof youtubePlayer.getCurrentTime !== "function") return;

  const currentTime = Math.floor(youtubePlayer.getCurrentTime());
  if (currentTime <= 0 || (!keepalive && currentTime === lastSavedPosition)) return;

  lastSavedPosition = currentTime;
  currentVideo.lastWatchedPosition = currentTime;

  try {
    const response = await fetch(`/api/videos/${currentVideo.id}/progress`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentTime }),
      keepalive
    });
    if (!response.ok) throw new Error(`Progress save failed with status ${response.status}`);
  } catch (error) {
    console.error("Unable to save playback progress:", error);
  }
}

function initializeYouTubePlayer(video) {
  currentVideo = video;
  lastSavedPosition = Math.floor(video.lastWatchedPosition || 0);

  const createPlayer = () => {
    youtubePlayer = new YT.Player("video-player", {
      videoId: video.id,
      playerVars: {
        autoplay: 0,
        controls: 1,
        cc_load_policy: 1,
        origin: window.location.origin
      },
      events: {
        onReady: (event) => {
          event.target.cueVideoById({
            videoId: video.id,
            startSeconds: Number(video.lastWatchedPosition) || 0
          });
          event.target.getIframe().title = video.title;
          clearInterval(progressTimer);
          progressTimer = setInterval(() => {
            if (event.target.getPlayerState() === YT.PlayerState.PLAYING) {
              savePlaybackPosition();
            }
          }, 5000);
        },
        onStateChange: (event) => {
          if (event.data === YT.PlayerState.PAUSED || event.data === YT.PlayerState.ENDED) {
            savePlaybackPosition();
          }
        }
      }
    });
  };

  if (window.YT?.Player) {
    createPlayer();
  } else {
    window.onYouTubeIframeAPIReady = createPlayer;
  }
}

async function navigateToVideo(playlistId, videoId) {
  if (!videoId) return;
  await savePlaybackPosition(true);
  const parameters = new URLSearchParams({ playlist: playlistId, video: videoId });
  window.location.assign(`${window.location.pathname}?${parameters.toString()}`);
}

function createSidebarIcon(path) {
  const icon = document.createElement("span");
  icon.className = "sidebar-icon";
  icon.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
      <path d="${path}"></path>
    </svg>`;
  return icon;
}

function renderSidebar(database, selectedPlaylist, selectedVideo) {
  const playlistList = document.querySelector("#playlist-list");
  const videoList = document.querySelector("#video-list");
  playlistList.replaceChildren();
  videoList.replaceChildren();

  document.querySelector("#playlist-count").textContent = database.playlists.length;
  document.querySelector("#video-count").textContent = selectedPlaylist.videos.length;

  database.playlists.forEach((playlist) => {
    const button = document.createElement("button");
    button.className = "playlist-button";
    button.type = "button";
    if (playlist.id === selectedPlaylist.id) button.classList.add("active");

    button.appendChild(createSidebarIcon("M3 7h6l2 2h10v10H3zM3 7V5h7l2 2"));
    const name = document.createElement("span");
    name.className = "playlist-name";
    name.textContent = playlist.title;
    const count = document.createElement("span");
    count.className = "playlist-count";
    count.textContent = playlist.videos.length;
    button.appendChild(name);
    button.appendChild(count);
    button.addEventListener("click", () => {
      if (playlist.id !== selectedPlaylist.id) {
        navigateToVideo(playlist.id, playlist.videos[0]?.id);
      }
    });
    playlistList.appendChild(button);
  });

  selectedPlaylist.videos.forEach((video) => {
    const button = document.createElement("button");
    button.className = "video-button";
    button.type = "button";
    if (video.id === selectedVideo.id) {
      button.classList.add("active");
      button.setAttribute("aria-current", "true");
    }

    const heading = document.createElement("span");
    heading.className = "video-button-heading";
    heading.appendChild(createSidebarIcon("m9 7 8 5-8 5zM5 4h14v16H5z"));
    const title = document.createElement("span");
    title.className = "video-title-text";
    title.textContent = video.title;
    heading.appendChild(title);
    button.appendChild(heading);

    const metadata = document.createElement("span");
    metadata.className = "video-meta";
    const duration = document.createElement("span");
    duration.textContent = video.duration || "YouTube";
    metadata.appendChild(duration);

    if (video.lastWatchedPosition > 0) {
      const resume = document.createElement("span");
      resume.className = "resume-time";
      resume.textContent = `Resume ${formatPlaybackTime(video.lastWatchedPosition)}`;
      metadata.appendChild(resume);
    }

    button.appendChild(metadata);
    button.addEventListener("click", () => {
      if (video.id !== selectedVideo.id) navigateToVideo(selectedPlaylist.id, video.id);
    });
    videoList.appendChild(button);
  });
}

function playNote(text) {
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN";
  window.speechSynthesis.speak(utterance);
}

function createNoteText(text) {
  const textContainer = document.createElement("span");
  textContainer.className = "note-text";

  const readings = pinyinPro.pinyin(text, { type: "array" });

  Array.from(text).forEach((character, index) => {
    const characterContainer = document.createElement("span");
    characterContainer.className = "character";

    const writtenCharacter = document.createElement("span");
    writtenCharacter.textContent = character;

    const reading = document.createElement("span");
    reading.className = "pinyin";
    reading.textContent = readings[index] === character ? "" : readings[index];

    characterContainer.appendChild(writtenCharacter);
    characterContainer.appendChild(reading);
    textContainer.appendChild(characterContainer);
  });

  return textContainer;
}

function createPlayButton(text) {
  const button = document.createElement("button");
  button.className = "play-note";
  button.type = "button";
  button.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4V5Z"></path>
      <path d="M15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"></path>
    </svg>`;
  button.setAttribute("aria-label", `Play: ${text}`);
  button.title = `Play: ${text}`;
  button.addEventListener("click", () => playNote(text));
  return button;
}

function createNoteLine(text, tagName) {
  const line = document.createElement(tagName);
  line.className = "note-line";
  line.dataset.content = text;
  line.dataset.noteType = tagName === "p" ? "parent" : "child";
  line.appendChild(createNoteText(text));
  line.appendChild(createPlayButton(text));
  return line;
}

function updateNoteLine(line, text) {
  const editor = line.querySelector(".note-editor");
  const noteText = createNoteText(text);

  if (editor) {
    line.replaceChild(noteText, editor);
  } else {
    line.replaceChild(noteText, line.querySelector(".note-text"));
  }

  line.replaceChild(createPlayButton(text), line.querySelector(".play-note"));
  line.dataset.content = text;
  line.classList.remove("editing");
}

function refreshChildNoteIndexes(noteContainer) {
  noteContainer.querySelectorAll(".child-notes .note-line").forEach((line, index) => {
    line.dataset.childIndex = index;
  });
}

function finishActiveEdit(mode = "commit") {
  if (!activeEdit || activeEdit.finished) return;

  const edit = activeEdit;
  edit.finished = true;
  activeEdit = null;

  const {
    line,
    input,
    previousText,
    isNew,
    isParent,
    childIndex,
    noteId,
    noteContainer,
    notesData,
    parentNotes
  } = edit;
  const note = notesData.notes[noteId];
  if (!note) return;

  const value = input.value.trim();
  const isEmpty = mode === "commit" && value.length === 0;
  const shouldRemove =
    (mode === "cancel" && isNew) ||
    (isEmpty && (!isParent || note.child_notes.length === 0));
  const shouldWarn = isEmpty && isParent && note.child_notes.length > 0;
  const text = mode === "cancel" ? previousText : value || previousText;

  if (shouldRemove) {
    if (isParent) {
      delete notesData.notes[noteId];
      noteContainer.remove();
      refreshInsertionButtons(parentNotes, notesData);
    } else {
      note.child_notes.splice(childIndex, 1);
      line.remove();
      refreshChildNoteIndexes(noteContainer);
    }
    return;
  }

  if (isParent) {
    note.content = text;
  } else {
    note.child_notes[childIndex] = text;
  }

  updateNoteLine(line, text);
  noteContainer.draggable = true;

  if (isParent) {
    const warning = noteContainer.querySelector(".note-warning");
    warning.hidden = !shouldWarn;
  }
}

function beginNoteEdit(line, parentNotes, notesData, isNew = false) {
  if (activeEdit?.line === line) return;
  if (activeEdit) finishActiveEdit();

  const textContainer = line.querySelector(".note-text");
  if (!textContainer) return;

  const noteContainer = line.closest(".parent-note");
  const noteId = noteContainer.dataset.noteId;
  const isParent = line.dataset.noteType === "parent";
  const childIndex = Number(line.dataset.childIndex);
  const input = document.createElement("input");
  input.className = "note-editor";
  input.type = "text";
  input.value = line.dataset.content;
  input.setAttribute("aria-label", isParent ? "Edit parent note" : "Edit child note");

  const edit = {
    line,
    input,
    previousText: line.dataset.content,
    isNew,
    isParent,
    childIndex,
    noteId,
    noteContainer,
    notesData,
    parentNotes,
    finished: false
  };

  activeEdit = edit;
  noteContainer.draggable = false;
  line.classList.add("editing");
  line.replaceChild(input, textContainer);

  if (isParent) {
    noteContainer.querySelector(".note-warning").hidden = true;
  }

  input.addEventListener("blur", () => {
    if (activeEdit === edit) finishActiveEdit();
  });

  input.addEventListener("keydown", (event) => {
    if (activeEdit !== edit) return;

    if (event.key === "Enter") {
      event.preventDefault();
      finishActiveEdit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      finishActiveEdit("cancel");
    }
  });

  input.focus();
  input.select();
}

function addChildNote(noteContainer, parentNotes, notesData) {
  if (!parentNotes.contains(noteContainer)) return;

  const note = notesData.notes[noteContainer.dataset.noteId];
  note.child_notes.push("");

  const line = createNoteLine("", "li");
  line.dataset.childIndex = note.child_notes.length - 1;
  noteContainer.querySelector(".child-notes").appendChild(line);
  beginNoteEdit(line, parentNotes, notesData, true);
}

function createParentNote(noteId, note, parentNotes, notesData) {
  const noteContainer = document.createElement("article");
  noteContainer.className = "parent-note";
  noteContainer.draggable = true;
  noteContainer.dataset.noteId = noteId;

  const deleteButton = document.createElement("button");
  deleteButton.className = "delete-note";
  deleteButton.type = "button";
  deleteButton.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18"></path>
    </svg>`;
  deleteButton.setAttribute("aria-label", "Delete parent note");
  deleteButton.title = "Delete parent note";
  deleteButton.addEventListener("click", (event) => {
    event.stopPropagation();
    if (activeEdit?.noteContainer === noteContainer) finishActiveEdit("cancel");
    delete notesData.notes[noteId];
    noteContainer.remove();
    refreshInsertionButtons(parentNotes, notesData);
  });
  noteContainer.appendChild(deleteButton);
  noteContainer.appendChild(createNoteLine(note.content, "p"));

  const warning = document.createElement("div");
  warning.className = "note-warning";
  warning.setAttribute("role", "alert");
  warning.textContent = "A parent note with child notes cannot be left empty.";
  warning.hidden = true;
  noteContainer.appendChild(warning);

  const childNotes = document.createElement("ol");
  childNotes.className = "child-notes";

  note.child_notes.forEach((childNote, index) => {
    const line = createNoteLine(childNote, "li");
    line.dataset.childIndex = index;
    childNotes.appendChild(line);
  });
  noteContainer.appendChild(childNotes);

  const addChildButton = document.createElement("button");
  addChildButton.className = "add-child-note";
  addChildButton.type = "button";
  addChildButton.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
      <path d="M12 5v14M5 12h14"></path>
    </svg>`;
  addChildButton.setAttribute("aria-label", "Add a child note");
  addChildButton.title = "Add a child note";
  addChildButton.addEventListener("click", () => {
    addChildNote(noteContainer, parentNotes, notesData);
  });
  noteContainer.appendChild(addChildButton);

  return noteContainer;
}

function addParentNote(parentNotes, notesData, index) {
  let noteNumber = Object.keys(notesData.notes).length + 1;
  while (notesData.notes[`parent_note_${noteNumber}`]) noteNumber++;

  const noteId = `parent_note_${noteNumber}`;
  const note = { content: "", child_notes: [] };
  notesData.notes[noteId] = note;

  const noteContainer = createParentNote(noteId, note, parentNotes, notesData);
  const notes = Array.from(parentNotes.querySelectorAll(".parent-note"));

  if (index < notes.length) {
    parentNotes.insertBefore(noteContainer, notes[index]);
  } else {
    parentNotes.appendChild(noteContainer);
  }

  refreshInsertionButtons(parentNotes, notesData);
  beginNoteEdit(
    noteContainer.querySelector('[data-note-type="parent"]'),
    parentNotes,
    notesData,
    true
  );
}

function refreshInsertionButtons(parentNotes, notesData) {
  parentNotes.querySelectorAll(".insert-note").forEach((button) => button.remove());

  const notes = Array.from(parentNotes.querySelectorAll(".parent-note"));

  for (let index = 1; index < notes.length; index++) {
    const button = document.createElement("button");
    button.className = "insert-note";
    button.type = "button";
    button.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <path d="M12 5v14M5 12h14"></path>
      </svg>`;
    button.setAttribute("aria-label", "Add a parent note here");
    button.title = "Add a parent note here";
    button.addEventListener("click", () => addParentNote(parentNotes, notesData, index));
    parentNotes.insertBefore(button, notes[index]);
  }
}

function enableNoteReordering(parentNotes, onReorder) {
  let draggedNote = null;

  parentNotes.addEventListener("dragstart", (event) => {
    draggedNote = event.target.closest(".parent-note");
    if (!draggedNote || activeEdit?.noteContainer === draggedNote) {
      event.preventDefault();
      draggedNote = null;
      return;
    }

    draggedNote.classList.add("dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", "");
  });

  parentNotes.addEventListener("dragover", (event) => {
    if (!draggedNote) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";

    const remainingNotes = Array.from(
      parentNotes.querySelectorAll(".parent-note:not(.dragging)")
    );
    const nextNote = remainingNotes.find((note) => {
      const bounds = note.getBoundingClientRect();
      return event.clientY < bounds.top + bounds.height / 2;
    });

    if (nextNote) {
      parentNotes.insertBefore(draggedNote, nextNote);
    } else {
      parentNotes.appendChild(draggedNote);
    }
  });

  parentNotes.addEventListener("drop", (event) => {
    if (draggedNote) event.preventDefault();
  });

  parentNotes.addEventListener("dragend", () => {
    if (!draggedNote) return;

    draggedNote.classList.remove("dragging");
    draggedNote = null;
    onReorder();
  });
}

function enableNoteEditing(parentNotes, notesData) {
  parentNotes.addEventListener("dblclick", (event) => {
    const textContainer = event.target.closest(".note-text");
    if (!textContainer) return;

    event.preventDefault();
    beginNoteEdit(textContainer.closest(".note-line"), parentNotes, notesData);
  });
}

async function loadVideo() {
  const response = await fetch("videos.json");
  const database = await response.json();
  const parameters = new URLSearchParams(window.location.search);
  const selectedPlaylist = database.playlists.find(
    (playlist) => playlist.id === parameters.get("playlist")
  ) || database.playlists[0];
  const video = selectedPlaylist.videos.find(
    (item) => item.id === parameters.get("video")
  ) || selectedPlaylist.videos[0];
  const videoId = video.id;

  document.title = video.title;
  document.querySelector(".video-title").textContent = video.title;
  renderSidebar(database, selectedPlaylist, video);
  initializeYouTubePlayer(video);

  const storageKey = `notes-${videoId}`;
  const notesResponse = await fetch(`notes/${videoId}.json`);
  const storedNotes = localStorage.getItem(storageKey);
  const notesData = storedNotes
    ? JSON.parse(storedNotes)
    : notesResponse.ok
      ? await notesResponse.json()
      : { notes: {} };
  const container = document.querySelector(".container");
  const workspace = document.querySelector(".workspace");
  const sidebarToggle = document.querySelector("#sidebar-toggle");
  const sidebarOpen = document.querySelector("#sidebar-open");
  const parentNotes = document.querySelector(".parent-notes");
  const pinyinToggle = document.querySelector("#pinyin-toggle");
  const addNoteButton = document.querySelector("#add-note");
  const saveNotesButton = document.querySelector("#save-notes");
  const transcript = document.querySelector("#transcript-panel");
  const transcriptToggle = document.querySelector("#transcript-toggle");

  sidebarToggle.addEventListener("click", () => {
    workspace.classList.add("sidebar-collapsed");
    sidebarToggle.setAttribute("aria-expanded", "false");
    sidebarOpen.setAttribute("aria-expanded", "true");
  });

  sidebarOpen.addEventListener("click", () => {
    workspace.classList.remove("sidebar-collapsed");
    sidebarToggle.setAttribute("aria-expanded", "true");
    sidebarOpen.setAttribute("aria-expanded", "false");
  });

  pinyinToggle.addEventListener("click", () => {
    const showPinyin = parentNotes.classList.toggle("show-pinyin");
    const label = showPinyin ? "Hide pinyin" : "Show pinyin";
    pinyinToggle.setAttribute("aria-label", label);
    pinyinToggle.setAttribute("aria-pressed", String(showPinyin));
    pinyinToggle.title = label;
  });

  transcriptToggle.addEventListener("click", () => {
    const hideTranscript = container.classList.toggle("transcript-hidden");
    const label = hideTranscript ? "Show transcript" : "Hide transcript";
    const arrow = hideTranscript ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6";
    transcript.setAttribute("aria-hidden", String(hideTranscript));
    transcript.inert = hideTranscript;
    transcriptToggle.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <path d="${arrow}"></path>
      </svg>`;
    transcriptToggle.setAttribute("aria-label", label);
    transcriptToggle.setAttribute("aria-expanded", String(!hideTranscript));
    transcriptToggle.title = label;
  });

  addNoteButton.addEventListener("click", () => {
    const index = parentNotes.querySelectorAll(".parent-note").length;
    addParentNote(parentNotes, notesData, index);
  });

  enableNoteReordering(parentNotes, () => {
    refreshInsertionButtons(parentNotes, notesData);
  });
  enableNoteEditing(parentNotes, notesData);

  const saveIcon = saveNotesButton.innerHTML;
  let saveFeedbackTimeout;

  saveNotesButton.addEventListener("click", async () => {
    if (activeEdit) finishActiveEdit();

    const orderedNotes = {};

    parentNotes.querySelectorAll(".parent-note").forEach((note) => {
      orderedNotes[note.dataset.noteId] = notesData.notes[note.dataset.noteId];
    });

    clearTimeout(saveFeedbackTimeout);
    saveNotesButton.disabled = true;
    saveNotesButton.setAttribute("aria-label", "Saving notes");
    saveNotesButton.title = "Saving notes";

    try {
      const saveResponse = await fetch(`/api/notes/${videoId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: orderedNotes })
      });

      if (!saveResponse.ok) {
        throw new Error(`Save failed with status ${saveResponse.status}`);
      }

      localStorage.removeItem(storageKey);
      saveNotesButton.classList.remove("save-failed");
      saveNotesButton.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="m5 12 4 4L19 6"></path>
        </svg>`;
      saveNotesButton.classList.add("saved");
      saveNotesButton.setAttribute("aria-label", "Notes saved");
      saveNotesButton.title = "Notes saved";
    } catch (error) {
      console.error("Unable to save notes:", error);
      saveNotesButton.classList.remove("saved");
      saveNotesButton.classList.add("save-failed");
      saveNotesButton.setAttribute("aria-label", "Save failed");
      saveNotesButton.title = "Save failed";
    } finally {
      saveNotesButton.disabled = false;
      saveFeedbackTimeout = setTimeout(() => {
        saveNotesButton.innerHTML = saveIcon;
        saveNotesButton.classList.remove("saved");
        saveNotesButton.classList.remove("save-failed");
        saveNotesButton.setAttribute("aria-label", "Save notes");
        saveNotesButton.title = "Save notes";
      }, 1500);
    }
  });

  Object.entries(notesData.notes).forEach(([noteId, note]) => {
    parentNotes.appendChild(createParentNote(noteId, note, parentNotes, notesData));
  });

  refreshInsertionButtons(parentNotes, notesData);
}

window.addEventListener("pagehide", () => savePlaybackPosition(true));

loadVideo().catch((error) => {
  console.error("Unable to load video:", error);
  document.querySelector(".video-title").textContent = "Unable to load video";
});
