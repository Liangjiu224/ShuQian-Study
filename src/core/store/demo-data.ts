import { createInitialReviewSchedule } from '../pedagogy/mastery';
import { MentalModelCard, StudyMaterial } from '../types';

const DEMO_STEPS_SVG = `<svg viewBox="0 0 600 340" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" style="fill:var(--accent)" />
    </marker>
    <marker id="arr-ok" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" style="fill:var(--ok)" />
    </marker>
    <marker id="arr-ink" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" style="fill:var(--ink-2)" />
    </marker>
  </defs>

  <!-- Step 1: Inclined plane and block -->
  <polygon points="150,255 420,255 420,105" style="fill:var(--paper);stroke:var(--rule);stroke-width:2" />
  <text x="200" y="246" font-size="14" style="fill:var(--ink-2)">倾角 θ = 30°</text>
  <g transform="translate(300,152) rotate(-30)">
    <rect x="-30" y="-21" width="60" height="42" rx="6" style="fill:var(--accent-soft);stroke:var(--accent);stroke-width:2" />
    <text x="0" y="5" text-anchor="middle" font-size="14" font-weight="bold" style="fill:var(--ink)">木块 m</text>
  </g>

  <!-- Step 2: Gravity straight down -->
  <g data-step="2">
    <line x1="300" y1="152" x2="300" y2="262" style="stroke:var(--ink-2);stroke-width:3" marker-end="url(#arr-ink)" />
    <text x="312" y="236" font-size="14" font-weight="bold" style="fill:var(--ink)">重力 mg</text>
    <text x="312" y="254" font-size="13" style="fill:var(--ink-2)">竖直向下拉</text>
  </g>
  <circle data-step="2-2" cx="300" cy="208" r="24" style="fill:none;stroke:var(--marker);stroke-width:4;opacity:0.9" />

  <!-- Step 3: Decompose along slope -->
  <g data-step="3">
    <line x1="300" y1="152" x2="225" y2="195" style="stroke:var(--accent);stroke-width:3.5" marker-end="url(#arr)" />
    <text x="148" y="166" font-size="14" font-weight="bold" style="fill:var(--accent)">下滑分力</text>
    <text x="146" y="185" font-size="13.5" style="fill:var(--accent)">mg·sin30°</text>
    <line x1="300" y1="152" x2="338" y2="216" style="stroke:var(--ok);stroke-width:2.5;stroke-dasharray:5 4" marker-end="url(#arr-ok)" />
    <text x="348" y="205" font-size="13" style="fill:var(--ok)">压斜面 mg·cos30°</text>
  </g>
  <rect data-step="3-3" x="138" y="146" width="112" height="50" rx="10" style="fill:none;stroke:var(--marker);stroke-width:3.5" />

  <!-- Step 4: Acceleration conclusion -->
  <g data-step="4">
    <rect x="46" y="290" width="510" height="38" rx="10" style="fill:var(--ok-soft);stroke:var(--ok);stroke-width:1.5" />
    <text x="301" y="314" text-anchor="middle" font-size="14.5" font-weight="bold" style="fill:var(--ok)">合外力 F = mg·sin30° = ma  ⇒  质量 m 约掉，加速度 a = g·sin30° = 5 m/s²</text>
  </g>
</svg>`;

const DEMO_MODEL_SVG = `<svg viewBox="0 0 720 260" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <marker id="marr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 1 L 10 5 L 0 9 z" style="fill:var(--accent)" />
    </marker>
  </defs>
  <rect x="24" y="42" width="185" height="165" rx="14" style="fill:var(--sheet);stroke:var(--rule);stroke-width:2" />
  <text x="116" y="74" text-anchor="middle" font-size="16" font-weight="bold" style="fill:var(--ink)">1. 找运动方向</text>
  <text x="116" y="106" text-anchor="middle" font-size="14" style="fill:var(--ink-2)">沿着斜面建坐标系</text>
  <text x="116" y="132" text-anchor="middle" font-size="14" style="fill:var(--ink-2)">垂直斜面：力互相抵消</text>
  <text x="116" y="158" text-anchor="middle" font-size="14" style="fill:var(--ink-2)">沿着斜面：决定加速度</text>

  <line x1="215" y1="124" x2="256" y2="124" style="stroke:var(--accent);stroke-width:3" marker-end="url(#marr)" />

  <rect x="266" y="42" width="188" height="165" rx="14" style="fill:var(--accent-soft);stroke:var(--accent);stroke-width:2" />
  <text x="360" y="74" text-anchor="middle" font-size="16" font-weight="bold" style="fill:var(--accent)">2. 拆重力两股劲</text>
  <text x="360" y="110" text-anchor="middle" font-size="15" font-weight="bold" style="fill:var(--ink)">下滑：mg·sinθ</text>
  <text x="360" y="136" text-anchor="middle" font-size="13.5" style="fill:var(--ink-2)">负责往下拉（真正加速）</text>
  <text x="360" y="170" text-anchor="middle" font-size="14" style="fill:var(--ink)">压面：mg·cosθ</text>

  <line x1="460" y1="124" x2="501" y2="124" style="stroke:var(--accent);stroke-width:3" marker-end="url(#marr)" />

  <rect x="510" y="42" width="186" height="165" rx="14" style="fill:var(--ok-soft);stroke:var(--ok);stroke-width:2" />
  <text x="603" y="74" text-anchor="middle" font-size="16" font-weight="bold" style="fill:var(--ok)">3. 套牛顿第二定律</text>
  <text x="603" y="112" text-anchor="middle" font-size="15" font-weight="bold" style="fill:var(--ink)">a = F合 / m</text>
  <text x="603" y="142" text-anchor="middle" font-size="14" style="fill:var(--ink-2)">光滑斜面：a = g·sinθ</text>
  <text x="603" y="170" text-anchor="middle" font-size="13.5" style="fill:var(--ok)">和物体轻重 m 无关！</text>
</svg>`;

export function createDemoData(): { materials: StudyMaterial[]; mentalModels: MentalModelCard[] } {
  const now = Date.now();
  const matId = 'demo_mat_1';
  const q1Id = 'demo_q_1';
  const q2Id = 'demo_q_2';

  const demoMaterial: StudyMaterial = {
    id: matId,
    title: '体验示范册 · 受力分解与函数图像入门',
    subject: '物理 / 数学',
    sourceType: 'demo',
    fileName: '舒芊体验示范题册.md',
    createdAt: now - 3600 * 1000,
    updatedAt: now - 1800 * 1000,
    status: 'ready',
    progressPercent: 100,
    progressText: '体验示范资料已就绪（配置 API 后即可实时追问与上传你自己的试卷）',
    extractionMethod: '内置互动示范册',
    rawExtractedText: '1. 斜面滑块加速度问题\n2. 二次函数开口与顶点问题',
    assessment: {
      summary: '这是一份帮你快速熟悉「舒芊」教学节奏的示范练习册：第 1 题已经示范了“原题高亮 + 边讲边画步进白板 + 划词侧栏追问”的完整形态；第 2 题留给你亲自体验学前主动回忆摸底！',
      knowledgeMap: [
        { name: '正交分解法', importance: '核心', questionCount: 1, brief: '把斜着的力拆成顺着路和压着路的两股劲' },
        { name: '牛顿第二定律', importance: '核心', questionCount: 1, brief: '合外力越大、物体越轻，加速就越猛' },
        { name: '二次函数顶点式', importance: '重要', questionCount: 1, brief: '一眼看出抛物线的最高点或最低点在哪' },
      ],
      questionTypes: [
        { type: '光滑斜面受力分析', count: 1, tip: '见到“光滑”先松口气：摩擦力为 0，专注拆重力！' },
        { type: '二次函数性质辨析', count: 1, tip: '配成顶点式 y = a(x − h)² + k，对称轴与最值一目了然。' },
      ],
      difficultyOverview: '两道均为概念架桥型基础题，适合零基础或刚学完概念还不熟应用的同学。',
      recommendedOrder: ['第 1 题', '第 2 题'],
      studyAdvice: '先点进第 1 题试试点“下一步”翻看白板、并试试用鼠标划词右侧追问；配置好 DeepSeek 或免费公益 API 后就能上传你自己的试卷照片或 PDF！',
    },
    questions: [
      {
        id: q1Id,
        materialId: matId,
        indexLabel: '第 1 题',
        questionType: '受力分析计算题',
        difficulty: '基础',
        subjectTag: '斜面受力与加速度',
        stem: '一个质量为 $m = 2\\,\\text{kg}$ 的木块，从倾角 $\\theta = 30^\\circ$ 的**光滑斜面**顶端由静止自由滑下。取重力加速度 $g = 10\\,\\text{m/s}^2$，求木块沿斜面下滑的加速度大小 $a$。',
        options: [],
        prerequisites: [
          { id: 'p1', name: '重力与支持力', brief: '地球往下拉，斜面顶着不让掉下去' },
          { id: 'p2', name: '力的正交分解', brief: '把一个力拆成互相垂直的两个方向' },
          { id: 'p3', name: '牛顿第二定律 F=ma', brief: '合外力决定加速度大小' },
        ],
        hiddenScaffold: {
          keyInsight: '抓住“光滑斜面”即无摩擦力，将重力沿斜面和垂直斜面分解，利用 $mg\\sin\\theta = ma$ 约去质量。',
          stepsOutline: ['识别“光滑”排除摩擦力', '画出重力并沿斜面方向分解', '代入 F=ma 求加速度'],
          commonTraps: ['把 sin30° 和 cos30° 搞反', '忘了题干给的 m=2kg 其实会被约掉'],
          referenceAnswer: '5 m/s²',
        },
        diagnostic: {
          completed: true,
          level: 'concept_fuzzy',
          conceptStates: { p1: 'know', p2: 'fuzzy', p3: 'know' },
          stuckNote: '知道 F=ma，但老是搞不清重力为什么要拆成 sin 和 cos',
          completedAt: now - 1800 * 1000,
        },
        highlights: [
          { id: 'hl_demo_1', text: '光滑斜面', source: 'question', createdAt: now - 1700 * 1000 },
        ],
        turns: [
          {
            id: 'turn_demo_1',
            role: 'assistant',
            createdAt: now - 1600 * 1000,
            blocks: [
              { t: 'focus', quote: '光滑斜面' },
              {
                t: 'text',
                md: '你已经懂 $F=ma$ 了，我们直接攻克最卡人的**力的正交分解**（把斜着使的劲，拆成“顺着滑梯推”和“压着滑梯”两股劲）。点下面白板的「下一步」，一步步看重力是怎么拆开的：',
              },
              {
                t: 'view',
                kind: 'steps',
                title: '为什么光滑斜面上的加速度只看 sin30°？',
                alt: '斜面木块受力四步分解图，从重力分解出下滑分力 mg sin30° 并代入 F=ma',
                steps: [
                  { say: '先看清光滑斜面：没有摩擦力，木块只受重力和支持力。' },
                  { say: '地球竖直向下拉木块（重力 mg），但木块只能沿斜面下滑。' },
                  { say: '把重力拆成两股劲：压斜面的被抵消，真正拉着往下滑的是 mg·sin30°。' },
                  { say: '代入牛顿第二定律 F=ma，质量 m 约掉，得出 a = 5 m/s²。' },
                ],
                svg: DEMO_STEPS_SVG,
              },
              {
                t: 'view',
                kind: 'formula',
                title: '核心公式一眼读懂',
                tex: 'a = \\frac{mg\\sin\\theta}{m} = g\\sin\\theta',
                parts: [
                  { sym: 'g', means: '重力加速度（本题取 10 m/s²）' },
                  { sym: '\\sin\\theta', means: '斜面越陡越大，30° 时正好等于 0.5' },
                  { sym: 'm', means: '分子分母都有质量 m，刚好互相约掉' },
                ],
                read: '在光滑斜面上，不管木块是 2 千克还是 200 千克，往下滑得一样快，只看斜面有多陡！',
              },
              {
                t: 'check',
                prompt: '试试小互动：如果把这题的木块换成 10 kg 的大铁块，在同一个光滑斜面上，加速度会变大吗？',
                options: ['不会变，还是 5 m/s²', '会变大，因为变重了', '有点迷糊，我想问问为什么是 sin 而不是 cos'],
              },
            ],
          },
        ],
        branches: [
          {
            id: 'branch_demo_1',
            anchorText: 'mg·sin30°',
            anchorSource: 'turn',
            anchorTurnId: 'turn_demo_1',
            title: '为什么下滑分力是 sin 而不是 cos？',
            createdAt: now - 1500 * 1000,
            colorTag: 'amber',
            turns: [
              {
                id: 'bt_1',
                role: 'user',
                createdAt: now - 1500 * 1000,
                userText: '为什么下滑分力乘的是 sin30° 而不是 cos30°？每次我都背混！',
                blocks: [],
              },
              {
                id: 'bt_2',
                role: 'assistant',
                createdAt: now - 1490 * 1000,
                blocks: [
                  {
                    t: 'text',
                    md: '记住一个**极限直觉法**，一辈子不会背混：想象把斜面放平（$\\theta = 0^\\circ$），木块根本不会下滑，下滑力一定是 $0$；而 $\\sin 0^\\circ = 0$、$\\cos 0^\\circ = 1$，所以顺着斜面的那一股劲铁定配 **$\\sin\\theta$**！',
                  },
                ],
              },
            ],
          },
        ],
        feynmanAttempts: [],
        transferQuizzes: [],
        masteryStatus: 'learning',
        updatedAt: now - 1490 * 1000,
      },
      {
        id: q2Id,
        materialId: matId,
        indexLabel: '第 2 题',
        questionType: '二次函数最值应用',
        difficulty: '基础',
        subjectTag: '二次函数顶点式',
        stem: '已知二次函数 $f(x) = -2x^2 + 8x - 3$，请判断其图像开口方向，并求出它在全体实数范围内的最大值及对应的 $x$ 值。',
        options: [],
        prerequisites: [
          { id: 'p1', name: '二次项系数 a 的作用', brief: '正数开口向上像笑脸，负数向下像山峰' },
          { id: 'p2', name: '配方法', brief: '把多项式凑成完全平方 (x − h)² 的形式' },
          { id: 'p3', name: '对称轴公式', brief: '抛物线左右对称的那条竖线 x = −b/(2a)' },
        ],
        hiddenScaffold: {
          keyInsight: '先看 a=-2<0 确定开口向下有最大值，再通过配方或对称轴公式求出顶点 (2, 5)。',
          stepsOutline: ['看系数 a 判断开口方向', '求对称轴或配方成顶点式', '读出顶点纵坐标即最大值'],
          commonTraps: ['提公因式 -2 时括号里 +8x 忘了变号成 -4x'],
          referenceAnswer: '开口向下，当 x=2 时取得最大值 5',
        },
        highlights: [],
        turns: [],
        branches: [],
        feynmanAttempts: [],
        transferQuizzes: [],
        masteryStatus: 'not_started',
        updatedAt: now - 3600 * 1000,
      },
    ],
  };

  const demoModel: MentalModelCard = {
    id: 'demo_model_1',
    title: '光滑斜面受力分解三步模型',
    subject: '物理',
    summary: '沿斜面建系 → 重力拆出下滑力 mg·sinθ → 套 F=ma 约掉质量 m，得出 a = g·sinθ。',
    kind: 'draw',
    svg: DEMO_MODEL_SVG,
    sourceMaterialId: matId,
    sourceQuestionId: q1Id,
    createdAt: now - 1200 * 1000,
    reviewSchedule: {
      ...createInitialReviewSchedule(now - 2 * 24 * 3600 * 1000),
      nextReviewAt: now - 1000, // Show 1 friendly review item on Home!
    },
  };

  return {
    materials: [demoMaterial],
    mentalModels: [demoModel],
  };
}
