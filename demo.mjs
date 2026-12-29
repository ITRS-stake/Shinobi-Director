const names={a:'风间',b:'苍羽',c:'南柯',d:'绯月',e:'千羽',f:'阿澈',g:'白夜',h:'渡鸦'}
const games=[['a','b',2,1],['c','d',0,2],['e','f',2,0],['g','h',2,1],['a','d',1,0],['e','g'],['','']].map(([home,away,homeScore,awayScore],i)=>({
  id:'m'+i,round:i<4?1:i<6?2:3,position:i<4?i+1:i<6?i-3:1,home,away,homeScore:homeScore??null,awayScore:awayScore??null,bestOf:3,
  state:i<4?'completed':i===4?'playing':i===5?'ready':'pending',winner:i<4?(homeScore>awayScore?home:away):''
}))
function side(bans,lineup,summons,scrolls){
  return {bans,lineup:lineup.map((name,i)=>({name,scroll:scrolls[i]})),summons}
}
const home=side(['纲手','小南','川木[楔二]','白[中秋限定]','春野樱[樱之愈梦]'],['旗木卡卡西 宇智波带土[神威连结]','千手扉间[永夜逐光]','我爱罗'],['猿魔','蛤蟆吉','镰鼬'],['水遁·水冲波','雷遁·地走','土遁·岩落'])
const away=side(['角都[晓·北]','蝎','宇智波带土[幽刃凌夜]','风祭萌黄[古堡奇遇]','老紫[奇拉比落风传]'],['大蛇丸[传说中的三忍]','迪鲁达','波风水门'],['蛤蟆仙人','蓝蛇','山椒鱼'],['火遁·鬼灯笼','土遁·地动','风遁·斩空波'])
export const demo={title:'木叶杯 · 巅峰邀请赛',names,games,featured:'m4',swiss:false,
  bans:['宇智波鼬[晓·朱]','自来也','宇智波佐助[篮球之星]','干柿鬼鲛'].map((name,i)=>({name,rank:i+1,votes:8-i})),
  reports:[{matchId:'m4',number:1,home:away,away:home,winner:'a'},{matchId:'m4',number:2,home,away,winner:''}]}
