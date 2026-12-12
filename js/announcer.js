/* Oche – darts announcer. Plays pre-made Kokoro clips (audio/*.mp3) in sequence, e.g.
   ["s100", "req_claire", "s32"] -> "One hundred!  Claire, you require  thirty two."
   Falls back to the phone's built-in voice when a clip is missing. */
(function (root) {
  'use strict';
  const Rec = root.OcheRec;
  const A = {
    ready: false, ext: 'mp3', have: new Set(), voice: null,
    queue: [], playing: false,
    el: typeof Audio !== 'undefined' ? new Audio() : null,

    async load() {
      try {
        const r = await fetch('audio/clips.json', { cache: 'no-cache' });
        if (!r.ok) return;
        const j = await r.json();
        this.ext = j.ext || 'mp3';
        this.voice = j.voice || null;
        this.have = new Set(j.clips || []);
        this.ready = this.have.size > 0;
        // Warm the offline cache in the background so the announcer works without signal
        const ids = [...this.have];
        let i = 0;
        const next = () => {
          if (i >= ids.length) return;
          fetch(`audio/${ids[i++]}.${this.ext}`).catch(() => {}).finally(() => setTimeout(next, 30));
        };
        setTimeout(next, 3000);
      } catch (_) { /* no clips yet: phone voice is used instead */ }
    },

    has(ids) { return this.ready && ids && ids.length && ids.every(id => this.have.has(id)); },

    // Map the short phrases the drills already say onto clips
    fromText(text) {
      const t = String(text).trim();
      let m;
      if (/^\d+$/.test(t)) return ['s' + (+t)];
      if ((m = t.match(/^(\d+) left$/))) return ['s' + m[1], 'left'];
      if ((m = t.match(/^Shanghai! (\d+)$/))) return ['shanghai', 's' + m[1]];
      return { 'Bust': ['bust'], 'Game shot': ['gameshot'], 'Personal best!': ['pb'], 'No score': ['s0'] }[t] || null;
    },

    // mode: 'announcer' | 'phone' | 'off'
    speak(clips, text, mode) {
      if (mode === 'off') return;
      if (!clips && text) clips = this.fromText(text);
      if (mode === 'announcer' && this.has(clips) && this.el) {
        this.queue = clips.slice();   // newest call wins: don't let announcements pile up
        this.playNext(true);
        return;
      }
      if (text && Rec) Rec.say(text);
    },

    playNext(restart) {
      if (restart && this.playing) { try { this.el.pause(); } catch (_) {} }
      const id = this.queue.shift();
      if (!id) {
        this.playing = false;
        if (Rec) Rec.muteUntil = Date.now() + 350;
        return;
      }
      this.playing = true;
      if (Rec) Rec.muteUntil = Date.now() + 15000; // don't let the mic hear the announcer
      this.el.src = `audio/${id}.${this.ext}`;
      this.el.onended = () => this.playNext(false);
      this.el.onerror = () => this.playNext(false);
      const p = this.el.play();
      if (p && p.catch) p.catch(() => { this.playing = false; if (Rec) Rec.muteUntil = 0; });
    }
  };
  root.OcheAnnouncer = A;
  A.load();
})(window);
