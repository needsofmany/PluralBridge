// Dependency-free tests of the actual Fronting demo script through a minimal DOM adapter.
// Browser layout, native pointer capture and visual rendering require a browser test.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const scriptPath = [path.join(__dirname, "../src/js/fronting-demo.js"), path.join(__dirname, "fronting-demo.js")].find(p => fs.existsSync(p));
const source = fs.readFileSync(scriptPath, "utf8");
class Element {
    constructor(tag) {
        this.tagName = tag; this.children = []; this.dataset = {}; this.style = {}; this.attributes = {}; this.listeners = {};
        this.className = ""; this.value = ""; this.scrollTop = 0; this.scrollLeft = 0; this.hidden = false;
        this.classList = { toggle: (c, on) => { const set = new Set(this.className.split(/\s+/).filter(Boolean)); if (on) set.add(c); else set.delete(c); this.className = [...set].join(" "); } };
    }
    set textContent(v) { this.text = String(v); this.children = []; }
    get textContent() { return (this.text || "") + this.children.map(c=>c.textContent).join(""); }
    set innerHTML(html) {
        this.replaceChildren(); const stack = [this];
        for (const token of html.match(/<[^>]+>|[^<]+/g) || []) {
            if (token.startsWith("</")) { stack.pop(); continue; }
            if (!token.startsWith("<")) { stack.at(-1).text = (stack.at(-1).text || "") + token; continue; }
            const [, tag, attrs] = token.match(/^<([\w-]+)([^>]*)>$/);
            const child = new Element(tag);
            for (const a of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
                const [, key, v] = a; if (key === "class") child.className = v;
                else if (key.startsWith("data-")) child.dataset[key.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())] = v;
                else if (key === "hidden") child.hidden = true;
                else if (key === "value") child.value = v;
                else child.setAttribute(key, v || "");
            }
            stack.at(-1).append(child); if (!["input", "br"].includes(tag)) stack.push(child);
        }
    }
    append(...nodes) { nodes.forEach(n=>{ n.parentElement = this; this.children.push(n); }); }
    replaceChildren(...nodes) { this.children = []; this.text = ""; this.append(...nodes); }
    setAttribute(k,v) { this.attributes[k] = String(v); }
    addEventListener(k,f) { (this.listeners[k] ||= []).push(f); }
    matches(s) {
        if (s.startsWith(".")) return this.className.split(/\s+/).includes(s.slice(1));
        const attr = s.match(/^\[data-([\w-]+)="([^"]+)"\]$/);
        if (attr) return this.dataset[attr[1].replace(/-([a-z])/g,(_,c)=>c.toUpperCase())] === attr[2];
        if (s === "input:checked") return this.tagName === "input" && this.checked;
        return this.tagName === s;
    }
    closest(s) { return s.split(/,\s*/).some(p=>this.matches(p)) ? this : this.parentElement?.closest(s) || null; }
    querySelectorAll(s) { return this.children.flatMap(c=>[...(c.matches(s)?[c]:[]),...c.querySelectorAll(s)]); }
    querySelector(s) { return this.querySelectorAll(s)[0] || null; }
    emit(k, fields={}) { const e={target:this,preventDefault(){},stopPropagation(){},...fields}; this["on"+k]?.(e); (this.listeners[k]||[]).forEach(f=>f(e)); }
    focus() {}
    setPointerCapture() {}
    getBoundingClientRect() { return {width:600}; }
}
function setup() {
    const output = new Element("div");
    const window = {};
    const document = {getElementById:()=>output,createElement:tag=>new Element(tag),activeElement:null};
    vm.runInNewContext(source,{window,document,Intl,Date,Math,Set,Number,String,setInterval:()=>1,clearInterval(){},setTimeout(){}});
    window.PluralBridge.frontingDemo.render();
    const get=k=>output.querySelector('[data-fd="'+k+'"]');
    const preset=k=>get("presets").querySelector('[data-range="'+k+'"]').emit("click");
    return {get,preset};
}
test("Changing range refreshes members and preserves selections; bulk toggle applies to visible time slice",()=>{
    const {get,preset}=setup();
    const filters=()=>get("filter-list").querySelectorAll("input");
    assert.equal(filters().length,12);
    const alex=filters()[0]; alex.checked=false; alex.emit("change");
    assert.equal(get("timeline").querySelectorAll(".fd-timeline-row").length,11);
    preset("1h"); assert.ok(filters().length<12);
    preset("1D"); assert.equal(filters()[0].checked,false);
    get("all").emit("click"); assert.equal(filters().filter(c=>c.checked).length,12);
    get("all").emit("click"); assert.equal(get("record-body").children.length,0);
    get("all").emit("click"); assert.ok(get("record-body").children.length>0);
    get("search").value="Morgan"; get("search").emit("input"); assert.equal(filters().length,1);
});
test("Custom duration, exact range, scrubber handles and range pan update the same range",()=>{
    const {get,preset}=setup();
    get("amount").value="5"; get("unit").value="3600000"; get("length").emit("submit");
    assert.equal(get("duration").textContent,"5h 0m");
    const startInput=get("start-input").value,endInput=get("end-input").value;
    preset("1W");
    get("start-input").value=startInput; get("end-input").value=endInput; get("exact").emit("submit");
    assert.equal(get("duration").textContent,"5h 0m");
    preset("1W");
    const drag=(target,delta)=>{get("track").emit("pointerdown",{target,button:0,pointerId:1,clientX:300});get("track").emit("pointermove",{pointerId:1,clientX:300+delta});get("track").emit("pointerup");};
    const oldStart=get("overview-start").textContent,oldEnd=get("overview-end").textContent;
    drag(get("left"),-30); assert.notEqual(get("overview-start").textContent,oldStart); assert.equal(get("overview-end").textContent,oldEnd);
    drag(get("right"),-20); assert.notEqual(get("overview-end").textContent,oldEnd);
    const span=get("duration").textContent, before=get("overview-start").textContent;
    drag(get("window"),-20); assert.notEqual(get("overview-start").textContent,before); assert.equal(get("duration").textContent,span);
    const prior=get("overview-start").textContent; get("prev").emit("click"); assert.notEqual(get("overview-start").textContent,prior);
});
test("Add multiple current members, end exactly one, end all, and reset on re-render",()=>{
    const {get}=setup();
    assert.equal(get("current").querySelectorAll(".fd-current-row").length,2);
    get("add").emit("click"); get("choices").querySelectorAll("input").forEach(c=>c.checked=true);
    get("confirm-add").emit("click"); assert.equal(get("current").querySelectorAll(".fd-current-row").length,12);
    get("current").querySelectorAll("button")[0].emit("click"); assert.equal(get("current").querySelectorAll(".fd-current-row").length,11);
    get("end-all").emit("click"); assert.equal(get("current").querySelectorAll(".fd-current-row").length,0);
    assert.equal(setup().get("current").querySelectorAll(".fd-current-row").length,2);
});
test("One-window arrows sit at opposite ends of the overview track, Custom expands and collapses with its chevron",()=>{
    const {get}=setup(), nav=get("overview-navigation");
    assert.deepEqual(nav.children.map(child=>child.dataset.fd),["prev","track","next"]);
    assert.equal(nav.parentElement,get("overview"));
    assert.equal(get("left").parentElement,get("track"));
    assert.equal(get("right").parentElement,get("track"));
    assert.equal(get("right").style.left,"clamp(20px, 100%, calc(100% - 20px))");
    assert.match(get("left").style.left,/^clamp\(0px, calc\(.*% - 20px\), calc\(100% - 40px\)\)$/);
    assert.deepEqual(get("chart-navigation").children.map(child=>child.dataset.fd),["range"]);
    assert.equal(get("custom").querySelector(".fd-chevron").textContent,"›");
    assert.equal(get("custom-panel").hidden,true);
    assert.equal(get("custom").attributes["aria-expanded"],"false");
    get("custom").emit("click");
    assert.equal(get("custom-panel").hidden,false);
    assert.equal(get("custom").attributes["aria-expanded"],"true");
    get("custom").emit("click");
    assert.equal(get("custom-panel").hidden,true);
    assert.equal(get("custom").attributes["aria-expanded"],"false");
    const initialRange=get("range").textContent;
    const initialStart=Number(get("left").attributes["aria-valuenow"]);
    const initialEnd=Number(get("right").attributes["aria-valuenow"]);
    const windowSize=initialEnd-initialStart;
    get("prev").emit("click");
    assert.equal(Number(get("left").attributes["aria-valuenow"]),initialStart-windowSize);
    assert.equal(Number(get("right").attributes["aria-valuenow"]),initialEnd-windowSize);
    get("next").emit("click");
    assert.equal(get("range").textContent,initialRange);
    assert.equal(Number(get("left").attributes["aria-valuenow"]),initialStart);
    assert.equal(Number(get("right").attributes["aria-valuenow"]),initialEnd);
    presetAll();
    function presetAll() {
        get("presets").querySelector('[data-range="All"]').emit("click");
        assert.equal(get("left").style.left,"clamp(0px, calc(0% - 20px), calc(100% - 40px))");
        assert.equal(get("right").style.left,"clamp(20px, 100%, calc(100% - 20px))");
    }
});
test("Reset restores initial history range, 1D preset, filters, forms and selections without undoing current-front changes",()=>{
    const {get,preset}=setup();
    const initialRange=get("range").textContent;
    get("current").querySelectorAll("button")[0].emit("click");
    assert.equal(get("current").querySelectorAll(".fd-current-row").length,1);
    get("all").emit("click");
    preset("1W");
    get("prev").emit("click");
    get("search").value="Morgan"; get("search").emit("input");
    get("filter-toggle").emit("click");
    get("custom").emit("click");
    get("amount").value="5"; get("unit").value="60000";
    get("length").emit("submit");
    get("reset").emit("click");
    assert.equal(get("range").textContent,initialRange);
    assert.equal(get("presets").querySelector('[data-range="1D"]').attributes["aria-pressed"],"true");
    assert.equal(get("filter").hidden,false);
    assert.equal(get("custom-panel").hidden,true);
    assert.equal(get("search").value,"");
    assert.equal(get("amount").value,"24");
    assert.equal(get("unit").value,"3600000");
    assert.equal(get("filter-list").querySelectorAll("input").length,12);
    assert.ok(get("filter-list").querySelectorAll("input").every(c=>c.checked));
    assert.equal(get("current").querySelectorAll(".fd-current-row").length,1);
});
test("Main timeline supports mouse dragging from intervals and empty lanes while preserving click and native touch scrolling",()=>{
    const {get}=setup(), timeline=get("timeline"), bar=timeline.querySelector(".fd-bar");
    const lane=timeline.querySelector(".fd-lane");
    const down=(target,id,pointerType="mouse")=>timeline.emit("pointerdown",{target,pointerType,button:0,pointerId:id,clientX:100,clientY:150});
    const move=(id,y)=>timeline.emit("pointermove",{pointerId:id,buttons:1,clientX:100,clientY:y});
    const up=id=>timeline.emit("pointerup",{pointerId:id});
    let stopped=false, prevented=false;
    down(bar,1); move(1,90);
    assert.equal(timeline.scrollTop,60);
    assert.ok(timeline.className.includes("fd-dragging"));
    up(1);
    assert.ok(!timeline.className.includes("fd-dragging"));
    timeline.emit("click",{target:bar,detail:1,preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
    assert.equal(prevented,true); assert.equal(stopped,true);
    down(bar,2); move(2,148); up(2);
    prevented=false; stopped=false;
    timeline.emit("click",{target:bar,detail:1,preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
    assert.equal(prevented,false); assert.equal(stopped,false);
    bar.emit("click");
    assert.notEqual(get("detail").textContent,"Select a fronting interval to view its details.");
    down(lane,3); move(3,120); up(3);
    assert.equal(timeline.scrollTop,90);
    down(lane,4,"touch"); move(4,90); up(4);
    assert.equal(timeline.scrollTop,90);
    down(bar,5); move(5,100); up(5);
    prevented=false; timeline.emit("click",{target:bar,detail:0,preventDefault(){prevented=true;}});
    assert.equal(prevented,false);
});
test("Horizontal timeline drag pans the time window, updates the overview, preserves scale and vertical scroll, and supports touch",()=>{
    const {get}=setup(), timeline=get("timeline");
    const from=()=>Number(get("left").attributes["aria-valuenow"]);
    const to=()=>Number(get("right").attributes["aria-valuenow"]);
    const start=from(), end=to(), span=end-start;
    const rangeBefore=get("range").textContent;
    const down=(target,id,pointerType)=>timeline.emit("pointerdown",{target,pointerType,button:0,pointerId:id,clientX:300,clientY:150});
    const move=(id,x,y)=>timeline.emit("pointermove",{pointerId:id,buttons:1,clientX:x,clientY:y});
    const up=id=>timeline.emit("pointerup",{pointerId:id});
    timeline.scrollTop=28;
    down(timeline.querySelector(".fd-bar"),1,"mouse");
    move(1,450,155);
    assert.equal(from(),start-span/4);
    assert.notEqual(get("range").textContent,rangeBefore);
    move(1,600,185);
    assert.equal(from(),start-span/2);
    assert.equal(to(),end-span/2);
    assert.equal(timeline.scrollTop,28);
    assert.equal(get("presets").querySelector('[data-range="1D"]').attributes["aria-pressed"],"true");
    up(1);
    down(timeline.querySelector(".fd-lane"),2,"mouse");
    move(2,0,150);
    assert.equal(from(),start);
    assert.equal(to(),end);
    up(2);
    down(timeline.querySelector(".fd-lane"),3,"touch"); move(3,450,155); up(3);
    assert.equal(from(),start-span/4);
    assert.equal(to(),end-span/4);
    const pannedStart=from();
    down(timeline.querySelector(".fd-lane"),4,"mouse");
    move(4,303,120); move(4,450,90); up(4);
    assert.equal(from(),pannedStart);
    assert.equal(timeline.scrollTop,88);
});
