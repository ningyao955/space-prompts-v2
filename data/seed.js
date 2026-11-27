// 内置示例提示词：只读种子数据，不写入 localStorage。
// 页面通过 <script> 直接加载本文件，避免 file:// 下 fetch JSON 被拦截。
// v1.1：全部换成网上公开的真实 Muse 空间提示词（主要来源：Meta 官方示例），
// content 为英文原文的忠实中文翻译，author 字段写来源，不编人名。
// v1.2：每条按用户反馈扩写成详细版——保留原来的空间和意思，补上分区、
// 字段、操作和数据来源；标题、分类、来源、配图、id、时间戳都不变。
// v1.3：新增 6 条来自抖音「马丁没有早晨」翻译的 Paul J Lipsky 视频，原提示词为英文口述，已译成中文，作者栏写「马丁没有早晨（抖音）」。
window.SEED_PROMPTS = [
  {
    id: 'seed-101',
    title: '节日礼物追踪',
    content: `做一个节日礼物追踪空间，管 10 个人的礼物。

分三块：礼物清单（每人一行：姓名、关系、预算、想法、状态：没买／已买／已包装／已送出，可直接勾选改状态）；预算总览（每人预算 vs 实际花费，超了标红，底部算总账）；节日倒计时（按日期排，临近的在前）。

不要编人名和礼物，等我填；打开先显示还没买完的。`,
    // 原文："Build a gift tracker for 10 people with budget, idea, bought and wrapped columns."
    category: '生活记录',
    author: 'Meta 官方示例',
    createdAt: 1794794400000,
    image: 'images/gift-tracker.jpg',
    source: 'seed',
  },
  {
    id: 'seed-102',
    title: '购物中心',
    content: `做一个购物空间，把我想买的东西收在一起。

分两块：收藏（我 Instagram 上收藏的商品，显示图、价格、链接）；盯着的（Marketplace 上在看的 listing，显示价格变化）。

每件商品能标想买／已买／不买了，价格降了提醒我。不要自己加商品，只收我收藏和盯着的。`,
    // 原文："Make a shopping space that collects my Instagram saves and Marketplace listings I'm watching."
    category: '生活记录',
    author: 'Meta 官方示例',
    createdAt: 1794708000000,
    image: 'images/shopping-hub.jpg',
    source: 'seed',
  },
  {
    id: 'seed-103',
    title: '学校仪表盘',
    content: `做一个学校仪表盘，帮我盯学校的事。

从 Gmail 里找学校发来的活动邮件，抽出活动名、时间、地点，列成这个月的日程；点一条能看到原文；重要的活动自动加到我的 Google 日历上，并提前一天提醒我。

只读学校相关的邮件，别的不用管；日期拿不准的标出来问我，别自己猜。`,
    // 原文："Pull school event emails from Gmail into a dashboard and add the dates to my calendar."
    category: '学习效率',
    author: 'Meta 官方示例',
    createdAt: 1794621600000,
    image: 'images/school-dashboard.jpg',
    source: 'seed',
  },
  {
    id: 'seed-104',
    title: '音乐追踪',
    content: `做一个音乐追踪空间，盯我最喜欢的 5 位歌手。

分两块：新歌新专（谁发了什么，什么时候发的，能直接点去听）；演出（临近的演出时间、城市、票价，有票的标出来）。

歌手名单我来定；没有新消息就显示上次更新时间，别编演出信息。`,
    // 原文："Track new releases and upcoming shows for my five favourite artists."
    category: '娱乐玩法',
    author: 'Meta 官方示例',
    createdAt: 1794535200000,
    image: 'images/music-tracker.jpg',
    source: 'seed',
  },
  {
    id: 'seed-105',
    title: '婚礼策划',
    content: `做一个婚礼策划空间。

分三块：宾客（RSVP 状态：已邀／已回／待定，能改）；供应商（每家报价、已付／未付，发票贴进来）；待办（按月分，未做的在前，做完打勾）。

再加一个总预算条：已花多少、还剩多少。不要编宾客和金额，等我填。`,
    // 原文："Create a wedding planner with RSVPs, vendor invoices and a to-do list by month."
    category: '生活记录',
    author: 'Meta 官方示例',
    createdAt: 1794448800000,
    image: 'images/wedding-planner.jpg',
    source: 'seed',
  },
  {
    id: 'seed-106',
    title: '每日问答游戏',
    content: `做一个每天 5 道题的问答游戏，题目关于多伦多猛龙队。

每天出一套新题，有选择题也有填空，答完马上出分和正确答案；答错的题收进错题本，第二天再考一次。

再记一个连续答题天数和历史最高分。题目要真实，别编球员数据和比分。`,
    // 原文："Make a daily 5-question trivia game about the Toronto Raptors."
    category: '娱乐玩法',
    author: 'Meta 官方示例',
    createdAt: 1794362400000,
    image: 'images/trivia-game.jpg',
    source: 'seed',
  },
  {
    id: 'seed-107',
    title: '播客工作室',
    content: `做一个播客工作室空间。

分三块：单集想法（标题、一句话梗概、状态：想法／准备中／已录）；研究（每集的相关链接和资料，随手贴）；脚本草稿（每集一篇，能直接写、能改）。

按单集归在一起，别混了；没写的部分留空，别替我编内容。`,
    // 原文："Build a podcast space for episode ideas, research links and script drafts."
    category: '工作办公',
    author: 'Meta 官方示例',
    createdAt: 1794276000000,
    image: 'images/podcast-studio.jpg',
    source: 'seed',
  },
  {
    id: 'seed-108',
    title: '小店订单追踪',
    content: `做一个小店订单追踪空间。

分三块：新订单（今天来的，含买家、商品、金额）；待回复（还没回的顾客消息，标出等了多久）；今日发货（今天要寄的，按紧急程度排，能打勾）。

从我接单和聊天的应用里拉数据，保持最新；不要编订单和顾客。`,
    // 原文："Show my open orders and highlight what needs to ship today."
    category: '工作办公',
    author: 'Meta 官方示例',
    createdAt: 1794189600000,
    image: 'images/order-tracker.jpg',
    source: 'seed',
  },
  {
    id: 'seed-109',
    title: '自由职业客户中心',
    content: `做一个自由职业客户中心。

每个客户一张卡：当前项目、截止日期、发票状态（未发／已发／已付／逾期），逾期的标红排前面。

再加一块总览：这个月要收多少钱、已收多少、谁还没付。金额和日期以发票为准，别自己估。`,
    // 原文："Make a client hub with projects, deadlines and unpaid invoices."
    category: '工作办公',
    author: 'Meta 官方示例',
    createdAt: 1794103200000,
    image: 'images/client-hub.jpg',
    source: 'seed',
  },
  {
    id: 'seed-110',
    title: '旅行规划',
    content: `规划一个 4 天的蒙特利尔旅行，做成一个旅行空间。

分四块：机票（去程回程时间、航班号）；酒店（地址、入住退房时间）；晚餐预订（每天一家，时间地点）；逐日行程（每天上午下午晚上干什么，标出地址和交通方式）。

时间地点以我订好的为准，没订的留空问我，别编。`,
    // 原文："Plan a 4-day Montreal trip with flights, hotel, dinner bookings and a day-by-day itinerary."
    category: '出行规划',
    author: 'Meta 官方示例',
    createdAt: 1794045600000,
    image: 'images/trip-planner.jpg',
    source: 'seed',
  },
  {
    id: 'seed-111',
    title: '储蓄目标',
    content: `做一个储蓄目标空间，盯我存 2000 美元应急基金。

上面一个大进度条：已存多少、还差多少、百分比；下面每周目标：每周该存多少、这周存了没有，没达标标出来。

再记一笔账：每次存钱记一笔（日期、金额），能改能删。数字以我记的为准，别自己算。`,
    // 原文："Track my progress to a $2,000 emergency fund with a weekly target."
    category: '生活记录',
    author: 'Meta 官方示例',
    createdAt: 1794024000000,
    image: 'images/savings-goal.jpg',
    source: 'seed',
  },
  {
    id: 'seed-112',
    title: '一周晚餐计划',
    content: `做一个一周晚餐计划空间。

从我 Notion 里的食谱挑 5 顿工作日晚餐，按周一到周五排，每顿写清菜名和要用的主料；再根据这 5 顿自动出一张买菜清单，按菜市场分区（菜、肉、调料）列好，能打勾。

只用我 Notion 里有的食谱，没有的别编；换菜告诉我一声。`,
    // 原文："Plan weekday dinners from my Notion recipes and make a grocery list."
    category: '生活记录',
    author: 'Meta 官方示例',
    createdAt: 1794013200000,
    image: 'images/meal-planner.jpg',
    source: 'seed',
  },
  {
    id: 'seed-201',
    title: '游戏追踪器',
    content: `帮我做一个空间，追踪我想玩的游戏。

分三块：想玩的（星球大战：亡命之徒、阿凡达：潘多拉边境、霍格沃茨之遗、刺客信条，每款显示封面和状态）；已通关的（星球大战绝地：陨落的武士团，标成已完成）；再留一个空位随时加新游戏。

每款游戏能改状态、能写两句心得。游戏名单按我说的来，别自己加。`,
    category: '娱乐玩法',
    author: '马丁没有早晨（抖音）',
    createdAt: 1794481200000,
    image: 'images/game-tracker.jpg',
    source: 'seed',
  },
  {
    id: 'seed-202',
    title: '自动化仪表盘',
    content: `帮我做一个仪表盘空间，显示你现在正帮我跑的所有自动化任务。

顶部一张表：每个任务上次什么时候跑的、多久跑一次、要不要我处理、下次什么时候跑；左边每个任务配一个你的形象，每个形象穿不一样的衣服、戴不一样的帽子，代表不同的任务。

再想想还能加什么，让它更好看、更有用。任务以实际在跑的为准，别编。`,
    category: '工作办公',
    author: '马丁没有早晨（抖音）',
    createdAt: 1794479400000,
    image: 'images/automations-dashboard.jpg',
    source: 'seed',
  },
  {
    id: 'seed-203',
    title: '卡路里追踪器',
    content: `帮我做一个卡路里追踪应用。

我用手机拍下吃的，你分析照片、算出这顿吃了多少卡路里，记下来；日子久了能看到我每天吃了多少、随时间怎么变的。

第一版先做简单点：拍照、算卡路里、存记录、看趋势。卡路里按实际吃的算，别编。`,
    category: '生活记录',
    author: '马丁没有早晨（抖音）',
    createdAt: 1794477600000,
    image: 'images/calorie-tracker.jpg',
    source: 'seed',
  },
  {
    id: 'seed-204',
    title: '免费版 vs 付费版对比报告',
    content: `帮我做一个新空间，讲清楚付了钱的 Muse 和免费版到底有什么区别。

我一直在用免费版，用得挺多、功能也不少，所以我想知道：付费到底多给了什么？做一份对比报告，用图表和表格列出来，免费版有什么、付费版多什么、一目了然。

只写真实有的功能，别编，也别替我推荐买不买。`,
    category: '工作办公',
    author: '马丁没有早晨（抖音）',
    createdAt: 1794475800000,
    image: 'images/free-vs-paid.jpg',
    source: 'seed',
  },
  {
    id: 'seed-205',
    title: '独角兽双人桌游',
    content: `帮我做一个游戏空间，今晚我要带六岁的外甥女，她特别喜欢独角兽。

做一个双人桌游：掷骰子走路，每人一只独角兽，看谁先跑到中间的终点。再给点建议，怎么玩能让六岁小孩觉得好玩。

规则要简单、画面要可爱，适合小孩玩，别搞复杂了。`,
    category: '娱乐玩法',
    author: '马丁没有早晨（抖音）',
    createdAt: 1794474000000,
    image: 'images/unicorn-board-game.jpg',
    source: 'seed',
  },
  {
    id: 'seed-206',
    title: '晨报',
    content: `帮我做一个晨报空间。

我的 Mac Mini 上有个文件夹叫 YouTube Schedule，里面是我在做的视频；每天早上看一眼，找出当天分给我的任务，在晨报里列出今天要做的事。再把我 Google 日历上的事也拉进来，当天的日程一起显示。

每天早上自动更新。只显示当天的事，任务和日程以文件夹和日历里的为准，别编。`,
    category: '工作办公',
    author: '马丁没有早晨（抖音）',
    createdAt: 1794472200000,
    image: 'images/morning-report.jpg',
    source: 'seed',
  },
];
