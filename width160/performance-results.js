"use strict";
// A preference vote is never inferred to be a guess about X.
const PerformanceResults = (() => {
  const format = "width160-12000-abx/v1";
  const candidate = "Width 160 · 12,000";
  const baseline = comparison => comparison === "p01" ? "Performance 01" : "Input";
  const bitrates = [32, 48, 64, 96, 128, 192, 256, 320];
  const shortSet = [["MP3",48], ["AAC",48], ["MP3",64]];
  const defaults = {
    vocals: shortSet,
    odaq: shortSet,
    extended: [["MP3",48], ["MP3",64], ["MP3",48], ["AAC",48], ["MP3",48], ["MP3",64]]
  };
  const tracks = {
    vocals: ["Mate · Morning Light", "STEEP · Let Me Go", "Wellington Sea Shanty Society · Great Open Sea"],
    odaq: ["Easy Does It", "Creature from the Blackjack Table", "Amateur on Purpose"],
    extended: ["Amazing Grace", "In the Meantime", "Turning Points", "Lead Me", "Red to Blue", "String Quintet in C major, K. 515"]
  };
  function inputFor(set, clip, setting) {
    const [codec, bitrateKbps] = setting === "mixed" ? defaults[set][clip-1] : ["MP3", setting];
    return {codec, bitrateKbps};
  }

  function read(data) {
    const abx = data?.format === format;
    const trials = abx ? data.trials : data;
    const fail = () => { throw Error("Select a complete Width 160 results export."); };
    if (!Array.isArray(trials)) fail();
    const set = trials[0]?.set;
    if (typeof set !== "string" || !Object.hasOwn(tracks,set)) fail();
    const count = tracks[set].length;
    const comparison = trials[0]?.comparison;
    if (!["input","p01"].includes(comparison)) fail();
    const labels = [baseline(comparison), candidate];
    if (trials.length !== count) fail();
    const setting = trials[0]?.setting ?? "mixed";
    if (setting !== "mixed" && !bitrates.includes(setting)) fail();
    const clips = new Set();
    const rows = trials.map(t => {
      if (!Number.isInteger(t?.clip) || t.clip < 1 || t.clip > count || t.set !== set || t.comparison !== comparison || clips.has(t.clip) ||
          !Array.isArray(t.order) || t.order.length !== 2 || !labels.every(v => t.order.includes(v))) fail();
      if ((t.setting ?? "mixed") !== setting) fail();
      const {codec, bitrateKbps} = inputFor(set,t.clip,setting);
      if (t.setting !== undefined && (t.codec !== codec || t.bitrateKbps !== bitrateKbps)) fail();
      clips.add(t.clip);
      if (!["A","B","No preference"].includes(t.choice) && !(abx && t.choice == null)) fail();
      if (abx && (!["A","B"].includes(t.actual) || !["A","B"].includes(t.guess))) fail();
      if (!abx && typeof t.seenBeforeChoice !== "boolean") fail();
      const preference = t.choice === "A" ? t.order[0] : t.choice === "B" ? t.order[1] : t.choice ?? "Skipped";
      return {
        clip:t.clip, input:codec + " " + bitrateKbps + " kbps", a:t.order[0], b:t.order[1], preference,
        revealed:!abx && t.seenBeforeChoice,
        actual:abx ? t.actual : null, guess:abx ? t.guess : null
      };
    });
    const blind = rows.filter(r => !r.revealed && r.preference !== "Skipped");
    const tally = label => blind.filter(r => r.preference === label).length;
    return {
      abx, set, setting, rows, correct:abx ? rows.filter(r => r.guess === r.actual).length : null,
      other:labels[0], input:tally(labels[0]), processed:tally(candidate), ties:tally("No preference"),
      revealed:rows.filter(r => r.revealed).length, skipped:rows.filter(r => r.preference === "Skipped").length
    };
  }
  function add(parent, tag, text) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function show(container, data) {
    const score = read(data);
    container.replaceChildren();
    add(container,"h2",score.abx ? "Width 160 · ABX results" : "Width 160 · A/B preferences");
    const collection = {vocals:"Vocal mixes", odaq:"Studio mixes", extended:"Original set"}[score.set];
    add(container,"p",candidate + " vs " + score.other + " · " + collection + " · " + score.rows.length + " clips");
    add(container, "p", score.setting === "mixed" ?
      "Input bitrate varies by clip" : "Input bitrate · MP3 " + score.setting + " kbps");
    if (score.abx) add(container,"p",score.correct+" of "+score.rows.length+" X matches correct. Each guess has two possible answers.");
    add(container,"h3","Blind preferences");
    add(container,"p",score.other+" "+score.input+" · Width 160 "+score.processed+" · No preference "+score.ties);
    if (score.revealed) add(container,"p","Labels were visible before "+score.revealed+
      (score.revealed === 1 ? " choice. That vote is" : " choices. Those votes are")+" excluded from the blind count.");
    if (score.skipped) add(container,"p","Skipped preferences · "+score.skipped);
    const wrap=add(container,"div");
    wrap.className="result-scroll";
    const table=add(wrap,"table");
    const header=add(add(table,"thead"),"tr");
    const heads=["Clip","Input bitrate","A","B","Preferred",...(score.abx ? ["X","Guess","Correct"] : ["Labels seen first"])];
    for (const h of heads) add(header,"th",h);
    const body=add(table,"tbody");
    for (const r of score.rows) {
      const row=add(body,"tr");
      const tail=score.abx ? [r.actual,r.guess,r.actual===r.guess?"Yes":"No"] : [r.revealed?"Yes":"No"];
      for (const cell of [tracks[score.set][r.clip-1],r.input,r.a,r.b,r.preference,...tail]) add(row,"td",cell);
    }
  }
  return {format,read,show,bitrates,inputFor,candidate,baseline,tracks};
})();
