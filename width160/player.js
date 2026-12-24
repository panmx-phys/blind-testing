"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const problem = message => { $("problem").textContent = message; };
  const params = new URLSearchParams(location.search);
  const against = $("against");
  against.value = params.get("vs") === "p01" ? "p01" : "input";
  const abx = params.get("mode") === "abx";
  const debug = !abx && params.get("debug") === "1";
  const collection = $("collection");
  const requestedSet = params.get("set");
  let set = Object.hasOwn(PerformanceResults.tracks,requestedSet) ? requestedSet : "vocals";
  collection.value = set;
  const rate = 48000, frames = 16 * rate;
  const pairs = ["AB", "AR", "BR"];
  const slots = abx ? ["A","B","X","R"] : debug ? ["A", "B", "R", ...pairs] : ["A", "B", "R"];
  const readings = new Map();
  const sessions = new Map();
  const {bitrates, inputFor, candidate, baseline, tracks} = PerformanceResults;
  const requested = Number(params.get("bitrate"));
  let setting = params.get("bitrate") === "mixed" ? "mixed" :
    bitrates.includes(requested) ? requested : 48;
  const sessionKey = () => set + "-" + against.value + "-" + setting;
  function sessionFor() {
    const key = sessionKey();
    if (!sessions.has(key)) {
      const comparison = against.value;
      const other = baseline(comparison);
      const rows = tracks[set].map((_, i) => {
        const order = Math.random() < .5 ? [other,candidate] : [candidate,other];
        const row = {set, clip:i+1, order, comparison, setting, ...inputFor(set,i+1,setting)};
        if (abx) row.actual = Math.random() < .5 ? "A" : "B";
        return row;
      });
      sessions.set(key, rows);
    }
    return sessions.get(key);
  }
  let trials = sessionFor();
  if (abx) {
    document.body.classList.add("abx");
    document.title = "Width 160 · Blind ABX";
    $("preferenceLink").removeAttribute("aria-current");
    $("abxLink").setAttribute("aria-current","page");
    $("title").textContent = "Width 160 · ABX";
    $("introText").textContent = "Decide whether X matches A or B. R plays the reference. You can change your answer before viewing results.";
    for (const id of ["X","shortcutX","abxQuestion","optional"]) $(id).hidden = false;
    $("labels").hidden = true;
    $("save").textContent = "See results";

  }
  let index, buffers, ready = false;
  const decoder = new OfflineAudioContext(2, frames, rate);
  const presets = [[0, frames], [0, frames / 2], [frames / 2, frames]];
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const pressed = (el, on) => el.setAttribute("aria-pressed", String(on));
  const percent = n => (100 * n / frames) + "%";
  function seconds(n) {
    // Show enough digits to recover the same sample for a dragged endpoint.
    const short = (n / rate).toFixed(2);
    if (Math.round(Number(short) * rate) === n) return short;
    return (n / rate).toFixed(Math.ceil(Math.log10(rate))).replace(/0+$/, "");
  }
  function stamp(n) {
    const cs = Math.round(n * 100 / rate);
    return Math.floor(cs / 6000) + ":" + ((cs % 6000) / 100).toFixed(2).padStart(5, "0");
  }

  // Only the optional diagnostic view gets the extra buffers. The original
  // three versions and their gains stay untouched in both views.
  function addDifferences() {
    for (const pair of pairs) {
      const [a,b] = [...pair].map(id => buffers[order[slots.indexOf(id)]]);
      const diff = decoder.createBuffer(2, frames, rate);
      let power = 0, base = 0, peak = 0;
      for (let ch = 0; ch < 2; ch++) {
        const x = a.getChannelData(ch), y = b.getChannelData(ch);
        const out = diff.getChannelData(ch);
        for (let i = 0; i < frames; ++i) {
          const d = x[i] - y[i];
          out[i] = d;
          power += d * d;
          base += (x[i] * x[i] + y[i] * y[i]) / 2;
          peak = Math.max(peak, Math.abs(d));
        }
      }
      const gain = Math.min(32, .06 / Math.sqrt(power / (2 * frames)), .6 / peak);
      for (let ch = 0; ch < 2; ch++) {
        const out = diff.getChannelData(ch);
        for (let i = 0; i < frames; ++i) out[i] *= gain;
      }
      const level = (10 * Math.log10(power / base)).toFixed(1);
      const boost = (20 * Math.log10(gain)).toFixed(1);
      readings.set(pair, power ? "Difference " + level + " dB relative to the pair · Playback gain " +
        (gain >= 1 ? "+" : "") + boost + " dB" : "Identical samples");
      order.push(buffers.length);
      buffers.push(diff);
    }
  }

  function waveform() {
    // One common picture, pooled over all three sources. It never changes
    // with the selected letter, a seek, or the optional reveal.
    const powers = new Float64Array(192);
    for (const buffer of buffers.slice(0, 3)) {
      const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
      for (let j = 0; j < powers.length; ++j) {
        const a = Math.floor(j * frames / powers.length);
        const b = Math.floor((j + 1) * frames / powers.length);
        let sum = 0;
        for (let i = a; i < b; ++i) sum += left[i] ** 2 + right[i] ** 2;
        powers[j] += sum / Math.max(1, b - a);
      }
    }
    const peak = Math.max(1e-15, ...powers);
    const path = Array.from(powers, (p, j) => {
      const h = Math.max(1, Math.round(45 * Math.pow(p / peak, .32)));
      return "M" + (5 * j + 2) + " " + (50 - h) + "v" + (2 * h);
    }).join(" ");
    for (const name of ["allBars", "loopBars"]) $(name).setAttribute("d", path);
  }

  let order, selected;
  let start = 0, end = frames, offset = 0;
  let clock, pending = 0, drawing = false, drag = null;

  function notice() {
    const messages = [];
    if (clock && clock.ctx.sampleRate !== rate)
      messages.push("The browser is mixing the audio at " + clock.ctx.sampleRate + " Hz.");
    problem(messages.join(" "));
  }

  class Transport {
    constructor() {
      try { this.ctx = new AudioContext({sampleRate: rate}); }
      catch { this.ctx = new AudioContext(); }
      this.volume = this.ctx.createGain();
      this.volume.gain.value = Number($("volume").value) / 100;
      this.volume.connect(this.ctx.destination);
      this.live = null;
    }

    edgeCurve() {
      // One audio-rate control signal smooths the arbitrary loop seam for
      // all voices together. No samples are inserted, removed or shifted.
      if (this.edges?.start === start && this.edges.end === end) return this.edges.buffer;
      const buffer = this.ctx.createBuffer(1, frames, rate);
      const values = buffer.getChannelData(0);
      values.fill(1, start, end);
      const fade = Math.min(Math.round(rate * .002), Math.floor((end - start) / 8));
      for (let i = 0; i < fade; ++i) {
        values[start + i] = values[end - 1 - i] = .5 - .5 * Math.cos(Math.PI * i / fade);
      }
      this.edges = {start, end, buffer};
      return buffer;
    }

    play() {
      const ctx = this.ctx;
      const source = buffer => {
        const node = ctx.createBufferSource();
        node.buffer = buffer;
        node.loop = true;
        node.loopStart = start / rate;
        node.loopEnd = end / rate;
        return node;
      };
      const bus = ctx.createGain(), seam = ctx.createGain();
      bus.gain.value = 0;
      seam.gain.value = 0;
      const envelope = source(this.edgeCurve());
      envelope.connect(seam.gain);
      seam.connect(bus);
      bus.connect(this.volume);
      const voices = slots.map((slot, i) => {
        const node = source(buffers[order[i]]), level = ctx.createGain();
        const initial = Number(slot === selected);
        level.gain.value = initial;
        node.connect(level);
        level.connect(seam);
        return {slot, node, level, from: initial, to: initial};
      });
      const at = ctx.currentTime + .016;
      bus.gain.setValueAtTime(0, at);
      bus.gain.linearRampToValueAtTime(1, at + .006);
      const sources = [...voices.map(v => v.node), envelope];
      for (const node of sources) node.start(at, offset / rate);
      this.live = {at, offset, start, end, voices, sources, bus, changed: at};
    }

    frame() {
      const g = this.live;
      if (!g) return offset;
      const elapsed = Math.max(0, Math.floor((this.ctx.currentTime - g.at) * rate + 1e-6));
      return g.start + (g.offset - g.start + elapsed) % (g.end - g.start);
    }

    choose() {
      const g = this.live;
      if (!g) return;
      const now = this.ctx.currentTime, fade = .012;
      const part = clamp((now - g.changed) / fade, 0, 1);
      for (const v of g.voices) {
        // Interpolate the preceding ramp, even during rapid A to B to R.
        // Complementary gains sum to one throughout a switch.
        v.from += (v.to - v.from) * part;
        v.to = Number(v.slot === selected);
        if (now <= g.at) v.from = v.to;
        const gain = v.level.gain;
        gain.cancelScheduledValues(now);
        gain.setValueAtTime(v.from, now);
        gain.linearRampToValueAtTime(v.to, now + fade);
      }
      g.changed = now;
    }

    stop() {
      const g = this.live;
      if (!g) return;
      offset = this.frame();
      const t = this.ctx.currentTime;
      const gain = g.bus.gain;
      gain.cancelScheduledValues(t);
      gain.setValueAtTime(clamp((t - g.at) / .006, 0, 1), t);
      gain.linearRampToValueAtTime(0, t + .006);
      g.sources[0].onended = () => g.bus.disconnect();
      for (const node of g.sources) node.stop(t + .007);
      this.live = null;
    }
  }

  function position(n) {
    $("wave").style.setProperty("--position", percent(n));
    $("wave").setAttribute("aria-valuenow", n);
    $("wave").setAttribute("aria-valuetext", stamp(n));
    $("current").textContent = stamp(n);
  }

  function draw() {
    if (!clock?.live || drawing) return;
    drawing = true;
    requestAnimationFrame(() => {
      drawing = false;
      if (clock.live && !drag) position(clock.frame());
      draw();
    });
  }

  function transport() {
    const live = Boolean(clock?.live);
    $("action").textContent = live ? "Pause" : "Play";
    $("symbol").setAttribute("d", live ? "M3 2h4v12H3zM9 2h4v12H9z" : "M3 1.5L14 8 3 14.5Z");
    position(offset);
    draw();
  }

  function pause() {
    ++pending;
    clock?.stop();
    transport();
  }

  async function toggle() {
    if (clock?.live) { pause(); return; }
    const ticket = ++pending;
    try {
      if (!clock) clock = new Transport();
      await clock.ctx.resume();
      if (ticket !== pending) return;
      clock.play();
      transport();
      notice();
    } catch {
      problem("Audio couldn’t start. Check local playback permissions and try again.");
    }
  }

  function choose(letter) {
    if (letter !== selected) {
      selected = letter;
      clock?.choose();
    }
    for (const slot of slots) pressed($(slot), slot === selected);
    if (debug) $("meter").textContent = readings.get(selected) || "Full audio · Choose a pair to hear only its difference.";
  }

  function region(a, b) {
    $("wave").style.setProperty("--start", percent(a));
    $("wave").style.setProperty("--end", percent(b));
    $("start").value = seconds(a);
    $("end").value = seconds(b);
    presets.forEach(([lo, hi], i) => pressed($("preset" + i), lo === a && hi === b));
  }

  function move(n, a = start, b = end) {
    const live = Boolean(clock?.live);
    if (live) clock.stop();
    start = a;
    end = b;
    offset = clamp(n, a, b - 1);
    region(start, end);
    if (live) clock.play();
    transport();
  }

  function seek(n) {
    if (n < start || n >= end) move(n, 0, frames);
    else move(n);
  }

  function preset(i) {
    const [a, b] = presets[i];
    move(a, a, b);
  }

  function setupLoops() {
    presets.forEach(([a, b], i) => {
      const button = document.createElement("button");
      button.id = "preset" + i;
      button.onclick = () => preset(i);
      if (i < 10) {
        const hotkey = document.createElement("span");
        hotkey.className = "shortcut";
        hotkey.textContent = String(i);
        hotkey.setAttribute("aria-hidden", "true");
        button.appendChild(hotkey);
        button.setAttribute("aria-keyshortcuts", String(i));
      }
      const name = document.createElement("span");
      name.textContent = i ? seconds(a) + "–" + seconds(b) + " s" : "Whole clip";
      button.appendChild(name);
      $("presets").appendChild(button);
    });
    for (const id of ["start", "end"]) {
      const field = $(id);
      field.max = frames / rate;
      field.onchange = () => {
        const n = Math.round(Number(field.value) * rate);
        const a = id === "start" ? n : start;
        const b = id === "end" ? n : end;
        if (!field.value || !(0 <= a && a < b && b <= frames)) {
          region(start, end);
          problem("Enter two times inside this clip with the start before the end.");
          return;
        }
        notice();
        move(a, a, b);
      };
      field.onkeydown = e => {
        if (e.key === "Escape") { region(start, end); field.blur(); }
        if (e.key === "Enter") field.blur();
      };
    }

    const wave = $("wave");
    wave.setAttribute("aria-valuemax", frames - 1);
    const locate = e => {
      const r = wave.getBoundingClientRect();
      return clamp(Math.round((e.clientX - r.left) / r.width * frames), 0, frames);
    };
    wave.onpointerdown = e => {
      if (drag || e.button !== 0) return;
      wave.focus({preventScroll: true});
      const side = e.target.id === "startPin" ? -1 : e.target.id === "endPin" ? 1 : 0;
      drag = {side, pointer: e.pointerId, x: e.clientX, anchor: locate(e), moved: false};
      wave.setPointerCapture(e.pointerId);
    };
    wave.onpointermove = e => {
      if (!drag || drag.pointer !== e.pointerId) return;
      if (!drag.moved && Math.abs(e.clientX - drag.x) < 4) return;
      drag.moved = true;
      const n = locate(e);
      if (!drag.side && n === drag.anchor) { drag.moved = false; region(start, end); return; }
      let a, b;
      if (drag.side < 0) [a, b] = [Math.min(end - 1, n), end];
      else if (drag.side > 0) [a, b] = [start, Math.max(start + 1, n)];
      else {
        a = Math.min(n, drag.anchor, frames - 1);
        b = Math.max(n, drag.anchor, a + 1);
      }
      drag.bounds = [a, b];
      region(a, b);
      position(drag.side > 0 ? b - 1 : a);
    };
    wave.onpointerup = e => {
      if (!drag || drag.pointer !== e.pointerId) return;
      wave.onpointermove(e);
      const {moved, bounds, side} = drag;
      drag = null;
      if (moved) move(bounds[0], ...bounds);
      else if (side) move(side < 0 ? start : end - 1);
      else seek(Math.min(frames - 1, locate(e)));
    };
    wave.onlostpointercapture = wave.onpointercancel = e => {
      if (drag?.pointer !== e.pointerId) return;
      drag = null;
      region(start, end);
      position(clock?.live ? clock.frame() : offset);
    };
    wave.onkeydown = e => {
      const at = clock?.live ? clock.frame() : offset;
      const step = Math.round(rate * (e.shiftKey ? .01 : .1));
      const jumps = {ArrowLeft: at-step, ArrowRight: at+step, ArrowDown: at-step,
                     ArrowUp: at+step, Home: start, End: end-1};
      if (Object.hasOwn(jumps, e.key)) {
        e.preventDefault();
        move(jumps[e.key]);
      }
    };
  }

  function shortcuts(e) {
    if (!ready || drag || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target?.tagName === "SELECT" || e.target?.type === "number" || e.target?.isContentEditable) return;
    const letter = e.key.toUpperCase();
    if (slots.includes(letter)) { e.preventDefault(); choose(letter); }
    else if (/^\d$/.test(e.key) && presets[Number(e.key)]) {
      e.preventDefault();
      preset(Number(e.key));
    } else if (e.code === "Space") {
      if (e.target.closest("summary, #vote, #guess, .key")) return;
      e.preventDefault();
      toggle();
    }
  }

  function updateNote() {
    const t = trials[index];
    $("track").textContent = tracks[t.set][index];
    $("referenceNote").hidden = t.set !== "vocals";
    const input = setting === "mixed" ? t.codec + " " + t.bitrateKbps + " kbps" : "All clips";
    const done = trials.filter(x => abx ? x.guess : x.choice).length;
    $("rateNote").textContent = input + (debug ? "" : " · " + done + "/" + trials.length + " answered");
  }

  function refresh() {
    updateNote();
    const t = trials[index];
    for (const b of $("vote").children) pressed(b, t.choice === b.textContent);
    $("prev").disabled = index === 0;
    $("next").disabled = index === trials.length - 1;
    if (abx) for (const b of $("guess").children) pressed(b, t.guess === b.dataset.answer);
    $("save").disabled = !trials.every(x => abx ? x.guess : x.choice);
  }

  function audioPath(t, suffix) {
    const file = t.clip + "-" + suffix + ".js";
    const root = t.set === "extended" ? "" : t.set + "/";
    const base = inputFor(t.set,t.clip,"mixed");
    // Every rate shares the same reference. Reuse existing equal-rate MP3 pairs.
    if (suffix === "r" || (t.codec === base.codec && t.bitrateKbps === base.bitrateKbps))
      return root + "long/" + file;
    return root + "mp3/" + t.bitrateKbps + "/" + file;
  }

  // Each payload belongs to its own script element, even during fast switches.
  function loadAudio(path, signal) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const cleanup = () => {
        signal.removeEventListener("abort", cancel);
        script.remove();
      };
      function cancel() {
        cleanup();
        reject(new Error("Audio unavailable"));
      }
      script.onload = () => {
        cleanup();
        try {
          const data = atob(script.wav);
          const bytes = new Uint8Array(data.length);
          for (let i = 0; i < data.length; ++i) bytes[i] = data.charCodeAt(i);
          resolve(decoder.decodeAudioData(bytes.buffer));
        } catch (error) { reject(error); }
      };
      script.onerror = cancel;
      signal.addEventListener("abort", cancel, {once:true});
      script.src = "audio/" + path;
      document.head.appendChild(script);
    });
  }

  let loading, loadedTrack, resume = false;
  async function show(n, preserve = false) {
    const trackKey = set + "-" + n;
    preserve = preserve && loadedTrack === trackKey;
    loading?.abort();
    const request = loading = new AbortController();
    resume = preserve && (resume || !!clock?.live);
    ready = false;
    pause();
    drag = null;
    index = n;
    const t = trials[n];
    updateNote();
    $("player").inert = true;
    $("abxResults").hidden = true;
    $("introText").hidden = false;
    $("recording").hidden = false;
    $("labels").open = false;
    $("privacy").textContent = "Labels hidden";
    $("lock").setAttribute("d","M5.8 9V6a4.2 4.2 0 1 1 8.4 0v3");
    $("count").textContent = "Clip " + t.clip + " of " + trials.length;
    problem("Loading audio…");
    try {
      const other = t.comparison === "p01" ? "p" : "0";
      const next = await Promise.all([other,"n","r"].map(async suffix => {
        if (preserve && suffix === "r") return buffers[2];
        const b = await loadAudio(audioPath(t, suffix), request.signal);
        if (b.length !== frames || b.numberOfChannels !== 2) throw Error();
        return b;
      }));
      if (request !== loading) return;
      loadedTrack = trackKey;
      buffers = next;
    } catch {
      if (request !== loading) return;
      resume = false;
      $("player").hidden = true;
      problem("Audio unavailable. ");
      const retry = document.createElement("button");
      retry.textContent = "Retry";
      retry.onclick = () => show(n,preserve);
      $("problem").append(retry);
      return;
    }
    order = t.order[0] === candidate ? [1,0] : [0,1];
    // X uses the very same decoded buffer. Keep it out of the pooled
    // waveform so its identity never changes the displayed trace.
    if (abx) order.push(order[t.actual === "A" ? 0 : 1]);
    order.push(2);
    if (!abx) $("key").textContent = "A — " + t.order[0] + " · B — " + t.order[1];
    if (debug) addDifferences();
    waveform();
    choose(preserve && selected ? selected : "A");
    if (preserve) move(offset);
    else move(0,0,frames);
    refresh();
    notice();
    ready = true;
    $("player").hidden = false;
    $("player").inert = false;
    if (resume) {
      resume = false;
      await toggle();
    }
  }

  $("labels").ontoggle = () => {
    const open = $("labels").open;
    if (open && !abx) trials[index].revealed = true;
    $("privacy").textContent = open ? "Labels revealed" : "Labels hidden";
    $("lock").setAttribute("d", "M5.8 9V6a4.2 4.2 0 1 1 8.4 0" + (open ? "" : "v3"));
  };
  for (const b of $("guess").children) b.onclick = () => {
    if (!abx || !ready) return;
    trials[index].guess = b.dataset.answer;
    refresh();
  };
  for (const b of $("vote").children) b.onclick = () => {
    const t = trials[index];
    if (abx && t.choice === b.textContent) delete t.choice;
    else t.choice = b.textContent;
    t.seenBeforeChoice = !!t.revealed || $("labels").open;
    refresh();
  };
  $("prev").onclick = () => show(index-1);
  $("next").onclick = () => show(index+1);
  $("openResults").onclick = () => {
    pause();
    $("answerFile").click();
  };
  $("answerFile").onchange = async event => {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    try {
      if (file.size > 100000) throw Error();
      PerformanceResults.show($("saved"), JSON.parse(await file.text()));
    } catch {
      $("saved").textContent = "Choose a complete Width 160 A/B or ABX answers file.";
    }
    $("viewer").showModal();
  };
  function saveAnswers(data, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const suffix = setting === "mixed" ? "" : "-mp3-" + setting;
    a.download = "width160-12000-" + set + "-vs-" + against.value + "-" + name + (suffix || "-mixed") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href),5000);
  }
  $("save").onclick = () => {
    if (!ready || $("save").disabled) return;
    pause();
    if (!abx) return saveAnswers(trials, "ab");
    completed.add(sessionKey());
    showReport();
  };
  const completed = new Set();
  function showReport() {
    const data = {format:PerformanceResults.format, trials};
    PerformanceResults.show($("report"),data);
    $("downloadABX").onclick = () => saveAnswers(data, "abx");
    ready = false;
    $("player").hidden = true;
    $("abxResults").hidden = false;
    $("count").textContent = "Results";
    $("introText").hidden = true;
    $("recording").hidden = true;
    $("privacy").textContent = "Labels revealed";
    $("lock").setAttribute("d","M5.8 9V6a4.2 4.2 0 1 1 8.4 0");
    $("report").focus();
  }
  $("instructions").textContent = abx
    ? "Identify X on every clip to see the answers. Nothing is submitted automatically."
    : "Choose for every clip to save your answers. Nothing is submitted automatically.";
  if (debug) {
    $("mode").textContent = "Difference check";
    $("introText").textContent = "A, B and R play normally. Each pair plays only the difference, scaled for listening. Voting is off.";
    $("voting").hidden = $("save").hidden = true;
    $("differences").hidden = false;
    $("instructions").textContent = "Levels use the whole clip, even when looping. A larger difference does not imply a better sound.";
  }
  function syncLinks() {
    const url = new URL(location.href);
    url.searchParams.set("bitrate", setting);
    url.searchParams.set("vs", against.value);
    url.searchParams.set("set", set);
    if (location.protocol !== "file:") history.replaceState(null, "", url);
    const query = "bitrate=" + setting + "&vs=" + against.value + "&set=" + set;
    $("preferenceLink").href = "index.html?" + query;
    $("abxLink").href = $("newTest").href = "index.html?mode=abx&" + query;
  }
  {
    const select = $("bitrate");
    for (const kbps of bitrates) select.add(new Option("MP3 " + kbps + " kbps", String(kbps)));
    select.value = String(setting);
    $("quality").hidden = false;
    syncLinks();
    select.onchange = against.onchange = collection.onchange = event => {
      const changed = set !== collection.value;
      set = collection.value;
      if (changed) index = 0;
      setting = Number(select.value) || "mixed";
      if (event.target.matches(":focus:not(:focus-visible)")) event.target.blur();
      trials = sessionFor();
      syncLinks();
      if (completed.has(sessionKey())) {
        loading?.abort();
        loading = null;
        resume = false;
        pause();
        problem("");
        updateNote();
        showReport();
      } else {
        show(index, !changed);
      }
    };
    if (!debug) $("instructions").textContent += " Each music set, comparison and bitrate has separate answers. Save before changing modes or closing the tab.";
  }
  setupLoops();
  $("play").onclick = toggle;
  $("rewind").onclick = () => move(start);
  $("volume").oninput = () => {
    const volume = Number($("volume").value);
    $("level").textContent = volume + "%";
    if (clock) clock.volume.gain.setTargetAtTime(volume / 100, clock.ctx.currentTime, .01);
  };
  $("volume").oninput();
  $("duration").textContent = stamp(frames);
  for (const slot of slots) $(slot).onclick = () => choose(slot);
  document.addEventListener("keydown", shortcuts);
  const clip = Number(params.get("clip"));
  const first = debug && Number.isInteger(clip) && clip >= 1 && clip <= trials.length ? clip - 1 : 0;
  show(first).then(() => {
    if (!ready || !debug || !params.has("from") || !params.has("to")) return;
    const a = Math.round(Number(params.get("from")) * rate);
    const b = Math.round(Number(params.get("to")) * rate);
    if (a >= 0 && b <= frames && b - a >= rate / 10) move(a, a, b);
  });
})();
