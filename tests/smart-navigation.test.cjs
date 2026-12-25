// Run: node --test tests/*.test.cjs
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
const core=source.slice(source.indexOf("// SMART NAVIGATION CORE"),source.indexOf("// END SMART NAVIGATION CORE"));
const {uniVisibility,uniTreeIds,uniLayoutPositions}=new Function(core+"\nreturn {uniVisibility,uniTreeIds,uniLayoutPositions};")();
const parseSource=source.slice(source.indexOf("function parseStrictSyntax("),source.indexOf("// SMART NAVIGATION CORE"));
const parse=new Function(parseSource+"\nreturn parseStrictSyntax;")();
function fixture(){
  const nodes=new Map();
  const add=(id,parentId,extra={})=>{nodes.set(id,{id,parentId,children:[],width:156,height:64,...extra});if(parentId)nodes.get(parentId).children.push(id);};
  add("root",null);
  for(let i=0;i<13;i++){
    add("b"+i,"root");
    for(let j=0;j<4;j++){
      const id="c"+i+"_"+j;
      add(id,"b"+i);
      add("n"+i+"_"+j,null,{isSticker:true,noteAnchorId:id,width:270,height:120+j*23});
    }
  }
  add("extra",null,{isSticker:true,noteAnchorId:"c0_0",width:270,height:160});
  add("free",null,{isSticker:true,width:200,height:150});
  add("text",null,{isPlainText:true,width:140,height:48});
  return nodes;
}
test("collapse syntax preserves previous notes and rejects undeclared anchors",()=>{
  const parsed=parse("@MAIN| Root\n@1| Branch\n@COLLAPSE:1\n@1.1| Child\n@NOTE:1.1:blue| text");
  assert.equal(parsed[2].kind,"collapse");
  assert.equal(parsed[2].anchor,"1");
  assert.equal(parsed[4].kind,"note");
  assert.throws(()=>parse("@MAIN| Root\n@COLLAPSE:9"));
});
test("collapsed descendants and their notes are excluded without deletion",()=>{
  const nodes=fixture();const total=nodes.size;
  nodes.get("b0").collapsed=true;
  const visible=uniVisibility(nodes,"root",null,"all",new Set());
  assert.ok(visible.has("b0"));assert.ok(!visible.has("c0_0"));assert.ok(!visible.has("n0_0"));
  assert.equal(nodes.size,total);assert.ok(uniTreeIds(nodes,"root",false).has("c0_0"));
});
test("focus, selected notes and hide notes are independent filters",()=>{
  const nodes=fixture();
  const focus=uniVisibility(nodes,"root","b0","selected",new Set(["c0_0"]));
  assert.ok(focus.has("b0")&&focus.has("c0_0")&&focus.has("n0_0")&&focus.has("extra"));
  assert.ok(!focus.has("root")&&!focus.has("b1")&&!focus.has("n0_1")&&!focus.has("free"));
  const hidden=uniVisibility(nodes,"root",null,"hidden",new Set(["c0_0"]));
  assert.ok(!hidden.has("n0_0")&&!hidden.has("free")&&hidden.has("text"));
  const note=uniVisibility(nodes,"root",null,"selected",new Set(["n0_0"]));
  assert.ok(note.has("n0_0"));
});
for(const mode of ["tree","radial","clusters","outline"]){
  test(mode+" layout: 121 elements, no collisions and root at origin",()=>{
    const nodes=fixture();const output=uniLayoutPositions(nodes,"root",mode,"all");
    assert.equal(output.size,nodes.size);
    assert.equal(output.get("root").x,0);assert.equal(output.get("root").y,0);
    const entries=[...output];
    for(let i=0;i<entries.length;i++){
      const [id,p]=entries[i],a=nodes.get(id);
      assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
      for(let j=i+1;j<entries.length;j++){
        const [other,q]=entries[j],b=nodes.get(other);
        assert.ok(Math.abs(p.x-q.x)>=(a.width+b.width)/2||Math.abs(p.y-q.y)>=(a.height+b.height)/2,mode+" collision "+id+" / "+other);
      }
    }
  });
}
test("collapsed layout avoids assigning hidden descendant coordinates",()=>{
  const nodes=fixture();nodes.get("b0").collapsed=true;
  const output=uniLayoutPositions(nodes,"root","tree","selected");
  assert.ok(output.has("b0")&&!output.has("c0_0")&&!output.has("n0_0"));
});
test("hidden notes do not consume layout positions",()=>{
  const nodes=fixture();const output=uniLayoutPositions(nodes,"root","tree","hidden");
  assert.ok(!output.has("n0_0")&&!output.has("free")&&output.has("text"));
});
