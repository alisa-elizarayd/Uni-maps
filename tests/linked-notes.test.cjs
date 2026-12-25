// Run from the repository root: node --test tests/linked-notes.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const extract = (name, end) => source.slice(source.indexOf("function " + name + "("), source.indexOf(end, source.indexOf("function " + name + "(")));
const parseSrc = extract("parseStrictSyntax", "function applyInitialLayout");
const placeSrc = extract("placeImportedNotes", "// Новая функция для горизонтальной раскладки");
const parse = new Function(parseSrc + "\nreturn parseStrictSyntax;")();
test("legacy syntax and parent hierarchy", () => {
  const data = parse("@MAIN| Root\n@1| A\n@1.1| B");
  assert.equal(data.length, 3);
  assert.equal(data[2].parent, "1");
});
test("notes support root, multiple notes, color, line breaks and pipes", () => {
  const data = parse("@MAIN| Root\n@NOTE:MAIN| One\\nTwo\n@1| A\n@NOTE:1:pink| Example | extra\n@NOTE:1| Other");
  assert.equal(data[1].text, "One\nTwo");
  assert.equal(data[3].color, "#F8BBD0");
  assert.equal(data[3].text, "Example | extra");
  assert.equal(data[4].anchor, "1");
});
test("invalid note references, colors and lengths are rejected", () => {
  for (const bad of ["@NOTE:MAIN| x\n@MAIN| R", "@MAIN| R\n@NOTE:3| x", "@MAIN| R\n@NOTE:MAIN:invalid| x", "@MAIN| R\n@NOTE:MAIN| ", "@MAIN| R\n@NOTE:MAIN| " + "x".repeat(2001)]) {
    assert.throws(() => parse(bad));
  }
});
test("placement avoids existing nodes and other notes", () => {
  const state = {idCounter:3,nodes:new Map([["1",{id:"1",x:0,y:0,width:156,height:64}],["2",{id:"2",x:240,y:0,width:156,height:64}]])};
  const place = new Function("state", placeSrc + "\nreturn placeImportedNotes;")(state);
  place(parse("@MAIN| Root\n@NOTE:MAIN| One\n@1| A\n@NOTE:1:pink| Two\n@NOTE:1| Three"), new Map([["MAIN","1"],["1","2"]]));
  assert.equal(state.nodes.size,5);
  assert.equal(state.nodes.get("3").noteAnchorId,"1");
  assert.equal(state.nodes.get("4").noteAnchorId,"2");
  const all=[...state.nodes.values()];
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
    const a=all[i],b=all[j];
    assert.ok(Math.abs(a.x-b.x)>=(a.width+b.width)/2 || Math.abs(a.y-b.y)>=(a.height+b.height)/2);
  }
});
test("inline scripts compile", () => {
  for(const m of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    if(!/\bsrc\s*=/.test(m[1])&&m[2].trim())new Function(m[2]);
  }
});
