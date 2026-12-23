const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");
const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static("public"));

const bank = {
  "ذكاء": [
    ["ما العدد التالي: 2، 4، 8، 16، ؟", ["18","24","32","30"], 2],
    ["شيء كلما أخذت منه كبر، ما هو؟", ["البئر","العمر","الظل","الصوت"], 0],
    ["إذا كان اليوم الثلاثاء، فما اليوم بعد 10 أيام؟", ["الجمعة","السبت","الأحد","الاثنين"], 1],
    ["أي شكل له ثلاثة أضلاع؟", ["مربع","دائرة","مثلث","خماسي"], 2],
    ["معك 3 تفاحات وأخذت منها 2، كم تفاحة معك؟", ["1","2","3","5"], 1]
  ],
  "معلومات عامة": [
    ["ما عاصمة اليابان؟", ["بكين","طوكيو","سيول","بانكوك"], 1],
    ["كم عدد ألوان قوس قزح؟", ["5","6","7","8"], 2],
    ["ما أكبر كوكب في المجموعة الشمسية؟", ["الأرض","زحل","المشتري","المريخ"], 2],
    ["في أي قارة تقع البرازيل؟", ["آسيا","أفريقيا","أوروبا","أمريكا الجنوبية"], 3],
    ["ما الحيوان المعروف بسفينة الصحراء؟", ["الحصان","الجمل","الغزال","الفيل"], 1]
  ],
  "البيت والطبخ": [
    ["أي مكوّن يساعد العجين على الانتفاخ؟", ["الملح","الخميرة","الزيت","السكر فقط"], 1],
    ["ما الأداة الأنسب لتقشير البطاطس؟", ["مصفاة","مقشرة","مغرفة","مبشرة"], 1],
    ["أي مما يلي من منتجات الألبان؟", ["العدس","الزبادي","الأرز","الطحين"], 1],
    ["ما الذي يُستخدم عادةً لتكثيف الصلصة؟", ["النشا","الخل","الماء","الليمون"], 0],
    ["أي طريقة طهي تعتمد على البخار؟", ["القلي","الشوي","التبخير","التحمير"], 2]
  ],
  "سينما": [
    ["ما اسم الشخص الذي يخرج الفيلم؟", ["المنتج","المخرج","الممثل","كاتب الحوار"], 1],
    ["ما الوسيط الأساسي لعرض الأفلام قديماً؟", ["الشريط السينمائي","الأقراص المرنة","الفلاش","الأسطوانة"], 0],
    ["ماذا تعني كلمة ثلاثية سينمائية؟", ["ثلاثة ممثلين","ثلاثة أجزاء مترابطة","ثلاث ساعات","ثلاث كاميرات"], 1],
    ["من يكتب الحوار عادةً؟", ["كاتب السيناريو","المصور","المونتير","الموزع"], 0],
    ["ما اسم الموسيقى المصاحبة للفيلم؟", ["المؤثر البصري","الموسيقى التصويرية","الإضاءة","المونتاج"], 1]
  ]
};

const rooms = new Map();
const code = () => crypto.randomBytes(3).toString("hex").toUpperCase();
function publicState(room) {
  return {
    code: room.code, status: room.status, category: room.category,
    question: room.questions[room.index] ? {
      text: room.questions[room.index][0],
      options: room.questions[room.index][1],
      number: room.index + 1,
      total: room.questions.length,
      endsAt: room.endsAt
    } : null,
    players: room.players.map(p => ({id:p.id, name:p.name, score:p.score, answered:!!p.answer})),
    reveal: room.reveal ? {correct: room.reveal.correct, correctText: room.reveal.correctText} : null
  };
}
function emitRoom(room) { io.to(room.code).emit("state", publicState(room)); }

io.on("connection", socket => {
  socket.on("createRoom", ({name}, cb) => {
    let c; do { c = code(); } while (rooms.has(c));
    const room = {code:c, host:socket.id, players:[{id:socket.id,name:(name||"اللاعب الأول").slice(0,20),score:0,answer:null}],
      status:"lobby", category:"ذكاء", questions:[], index:0, endsAt:null, reveal:null};
    rooms.set(c, room); socket.join(c); socket.data.room=c; socket.data.player=socket.id;
    cb?.({ok:true, code:c, state:publicState(room)});
  });
  socket.on("joinRoom", ({code:c,name}, cb) => {
    const room = rooms.get(String(c||"").toUpperCase());
    if (!room) return cb?.({ok:false,error:"رمز الغرفة غير صحيح"});
    if (room.players.length >= 2) return cb?.({ok:false,error:"الغرفة مكتملة"});
    if (room.status !== "lobby") return cb?.({ok:false,error:"اللعبة بدأت بالفعل"});
    const player = {id:socket.id,name:(name||"اللاعب الثاني").slice(0,20),score:0,answer:null};
    room.players.push(player); socket.join(room.code); socket.data.room=room.code; socket.data.player=socket.id;
    emitRoom(room); cb?.({ok:true,code:room.code,state:publicState(room)});
  });
  socket.on("watchRoom", ({code:c}, cb) => {
    const room=rooms.get(String(c||"").toUpperCase());
    if(!room) return cb?.({ok:false,error:"ما لقينا الغرفة"});
    socket.join(room.code); socket.data.room=room.code; socket.data.tv=true;
    cb?.({ok:true,state:publicState(room)});
  });
  socket.on("startGame", ({category}, cb) => {
    const room=rooms.get(socket.data.room);
    if(!room || room.host!==socket.id) return cb?.({ok:false,error:"المضيف فقط يبدأ الجولة"});
    if(room.players.length!==2) return cb?.({ok:false,error:"انتظر دخول اللاعب الثاني"});
    room.category=bank[category] ? category : "ذكاء";
    room.questions=[...bank[room.category]].sort(()=>Math.random()-.5);
    room.index=0; room.status="playing"; room.reveal=null;
    room.players.forEach(p=>p.answer=null);
    room.endsAt=Date.now()+20000; emitRoom(room); cb?.({ok:true});
    clearTimeout(room.timer);
    room.timer=setTimeout(()=>reveal(room),20000);
  });
  socket.on("answer", ({choice}, cb) => {
    const room=rooms.get(socket.data.room);
    if(!room || room.status!=="playing") return cb?.({ok:false});
    const p=room.players.find(x=>x.id===socket.id);
    if(!p || p.answer!==null) return cb?.({ok:false});
    p.answer=Number(choice);
    const correct=room.questions[room.index][2];
    if(p.answer===correct) p.score+=10;
    emitRoom(room);
    if(room.players.every(x=>x.answer!==null)) reveal(room);
    cb?.({ok:true});
  });
  socket.on("nextQuestion", cb => {
    const room=rooms.get(socket.data.room);
    if(!room || room.host!==socket.id || room.status!=="playing" || !room.reveal) return cb?.({ok:false});
    room.index++;
    if(room.index>=room.questions.length){room.status="finished";room.reveal=null;emitRoom(room);return cb?.({ok:true});}
    room.players.forEach(p=>p.answer=null); room.reveal=null; room.endsAt=Date.now()+20000;
    emitRoom(room); clearTimeout(room.timer); room.timer=setTimeout(()=>reveal(room),20000); cb?.({ok:true});
  });
  socket.on("disconnect", () => {
    const c=socket.data.room, room=rooms.get(c);
    if(!room) return;
    if(room.host===socket.id){ io.to(c).emit("hostLeft"); rooms.delete(c); }
    else { room.players=room.players.filter(p=>p.id!==socket.id); emitRoom(room); }
  });
});
function reveal(room){
  if(room.status!=="playing" || room.reveal) return;
  const q=room.questions[room.index], correct=q[2];
  room.reveal={correct,correctText:q[1][correct]};
  emitRoom(room);
}
app.get("*",(req,res)=>res.sendFile(require("path").join(__dirname,"public","index.html")));
const port=process.env.PORT||3000;
server.listen(port,()=>console.log(`Tahaddi running on ${port}`));
