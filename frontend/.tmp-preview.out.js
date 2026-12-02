"use strict";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
const { useState, useEffect, useRef } = React;
const ICON = {
  home: [
    "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"
  ],
  list: [
    "M8 6h13",
    "M8 12h13",
    "M8 18h13",
    "M3 6h.01",
    "M3 12h.01",
    "M3 18h.01"
  ],
  users: [
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
    "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M22 21v-2a4 4 0 0 0-3-3.87",
    "M16 3.13a4 4 0 0 1 0 7.75"
  ],
  shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"],
  wallet: [
    "M20 7H5a2 2 0 0 1 0-4h13v4",
    "M3 5v14a2 2 0 0 0 2 2h15V7",
    "M16 14h.01"
  ],
  life: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z",
    "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3",
    "M12 17h.01"
  ],
  chart: ["M3 3v18h18", "M7 14l4-4 3 3 5-6"],
  bell: [
    "M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9",
    "M13.7 21a2 2 0 0 1-3.4 0"
  ],
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M21 21l-4.3-4.3"],
  check: ["M20 6 9 17l-5-5"],
  arrow: ["M5 12h14", "M12 5l7 7-7 7"],
  download: [
    "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4",
    "M7 10l5 5 5-5",
    "M12 15V3"
  ],
  alert: [
    "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
    "M12 9v4",
    "M12 17h.01"
  ],
  zap: ["M13 2 3 14h9l-1 8 10-12h-9l1-8z"],
  calendar: ["M3 9h18", "M3 4h18v17H3z", "M8 2v4", "M16 2v4"],
  menu: ["M3 6h18", "M3 12h18", "M3 18h18"],
  x: ["M18 6 6 18", "M6 6l12 12"],
  sun: [
    "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M12 2v2",
    "M12 20v2",
    "M4.93 4.93l1.41 1.41",
    "M17.66 17.66l1.41 1.41",
    "M2 12h2",
    "M20 12h2",
    "M6.34 17.66l-1.41 1.41",
    "M19.07 4.93l-1.41 1.41"
  ],
  moon: ["M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"]
};
function Icon({ name, size = 16, className = "" }) {
  return /* @__PURE__ */ jsx(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.8",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      className,
      "aria-hidden": "true",
      children: (ICON[name] || []).map((d, i) => /* @__PURE__ */ jsx("path", { d }, i))
    }
  );
}
const money = (n) => "KES " + n.toLocaleString("en-US");
const shortK = (n) => (n / 1e3).toFixed(1) + "k";
const initials = (name) => name.split(" ").map((p) => p[0]).slice(0, 2).join("");
function Avatar({ name, size = 36 }) {
  return /* @__PURE__ */ jsx("div", { className: "avatar text-xs", style: { width: size, height: size }, children: initials(name) });
}
function Sparkline({ data, color }) {
  const w = 88, h = 32, p = 2;
  const max = Math.max(...data), min = Math.min(...data);
  const pts = data.map((v, i) => [
    p + i * (w - 2 * p) / (data.length - 1),
    h - p - (v - min) / (max - min || 1) * (h - 2 * p)
  ]);
  const line = pts.map(
    (q, i) => (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1)
  ).join(" ");
  const area = line + ` L ${w - p} ${h} L ${p} ${h} Z`;
  const gid = "spark-" + color.slice(1);
  return /* @__PURE__ */ jsxs(
    "svg",
    {
      width: w,
      height: h,
      viewBox: `0 0 ${w} ${h}`,
      "aria-hidden": "true",
      className: "shrink-0",
      children: [
        /* @__PURE__ */ jsx("defs", { children: /* @__PURE__ */ jsxs("linearGradient", { id: gid, x1: "0", x2: "0", y1: "0", y2: "1", children: [
          /* @__PURE__ */ jsx("stop", { offset: "0%", stopColor: color, stopOpacity: "0.22" }),
          /* @__PURE__ */ jsx("stop", { offset: "100%", stopColor: color, stopOpacity: "0" })
        ] }) }),
        /* @__PURE__ */ jsx("path", { d: area, fill: `url(#${gid})` }),
        /* @__PURE__ */ jsx(
          "path",
          {
            d: line,
            fill: "none",
            stroke: color,
            strokeWidth: "1.6",
            strokeLinejoin: "round",
            strokeLinecap: "round"
          }
        )
      ]
    }
  );
}
const NAV = [
  {
    section: "Operations",
    items: [
      {
        id: "overview",
        label: "Overview",
        icon: "home",
        href: "overview.html",
        current: true
      },
      {
        id: "errands",
        label: "Errands",
        icon: "list",
        href: "errands.html",
        count: 7
      },
      {
        id: "providers",
        label: "Providers",
        icon: "users",
        href: "providers.html",
        count: 12
      },
      {
        id: "verification",
        label: "Verification",
        icon: "shield",
        count: 1,
        alert: true,
        off: true
      },
      { id: "finance", label: "Finance", icon: "wallet", off: true },
      {
        id: "support",
        label: "Support",
        icon: "life",
        href: "support.html",
        count: 1
      }
    ]
  },
  {
    section: "Insights",
    items: [
      {
        id: "analytics",
        label: "Analytics",
        icon: "chart",
        href: "analytics.html",
        off: true
      }
    ]
  }
];
const KPIS = [
  {
    label: "Open errands",
    value: "7",
    delta: "4 new vs 24 h ago",
    up: true,
    note: "3 awaiting confirmation",
    spark: [0, 2, 4, 3, 6, 5, 7],
    color: "#0ea5e9"
  },
  {
    label: "Providers online",
    value: "10",
    unit: "of 12",
    delta: "1 Express review \xB7 1 blocked",
    up: null,
    note: "Mercy Chebet paused",
    spark: [9, 10, 9, 10, 11, 10, 10],
    color: "#10b981"
  },
  {
    label: "Errand fees \xB7 24 h",
    value: "KES 2,030",
    delta: "7 accepted+ in 24 h",
    up: null,
    note: "Across 7 open errands",
    spark: [1190, 1560, 980, 1700, 1450, 2030, 2030],
    color: "#f43f5e"
  },
  {
    label: "Commission outstanding",
    value: "KES 2,085",
    delta: "1 near limit \xB7 1 blocked",
    up: null,
    note: "KES 205 settled this week",
    spark: [1700, 1780, 1820, 1950, 2010, 2040, 2085],
    color: "#f59e0b"
  }
];
const PRIORITY = [
  {
    id: 1,
    sev: "crit",
    who: "Mercy Chebet",
    area: "Ruringu \xB7 Delivery",
    issue: "Commission block active",
    meta: "KES 540 owed, above KES 500",
    action: "Open provider",
    doneLabel: "Opened",
    primary: true
  },
  {
    id: 2,
    sev: "warn",
    who: "Kevin Githinji",
    area: "Mukurweini \xB7 Queueing",
    issue: "Verification review pending",
    meta: "Applied 1 day ago \xB7 4 rated errands",
    action: "Open queue",
    doneLabel: "In review"
  },
  {
    id: 3,
    sev: "crit",
    who: "Beatrice Wairimu",
    area: "Karatina \xB7 Shopping",
    issue: "Open incident report",
    meta: "Receipt total above market average",
    action: "Review report",
    doneLabel: "In review"
  },
  {
    id: 4,
    sev: "warn",
    who: "Brian Kibet",
    area: "Kamakwa \xB7 Shopping",
    issue: "Approaching commission limit",
    meta: "KES 480 of KES 500",
    action: "Send reminder",
    doneLabel: "Reminder sent"
  },
  {
    id: 5,
    sev: "warn",
    who: "David Kiprop",
    area: "Kamakwa \xB7 Express",
    issue: "Reply window expired",
    meta: "Faith Wambui \xB7 no response in 30 min",
    action: "Review",
    doneLabel: "In review"
  }
];
const PRIORITY_FILTERS = ["All", "Blocked", "Near limit", "Review"];
const PRIORITY_MAP = {
  All: null,
  Blocked: "crit",
  "Near limit": "warn",
  Review: "info"
};
const FEES = [
  { day: "Tue", value: 312 },
  { day: "Wed", value: 128 },
  { day: "Thu", value: 340 },
  { day: "Fri", value: 250 },
  { day: "Sat", value: 520 },
  { day: "Sun", value: 350 },
  { day: "Mon", value: 130 }
];
const BOOKINGS = [
  { label: "Confirmed", value: 11, color: "#10b981" },
  { label: "Awaiting confirm", value: 4, color: "#f59e0b" },
  { label: "In progress", value: 1, color: "#0ea5e9" },
  { label: "Cancelled", value: 4, color: "#78716c" }
];
const STAGES = ["New", "Accepted", "Underway", "Awaiting confirm"];
const STAGE_TABS = ["All", ...STAGES];
const ERRANDS = [
  {
    id: "ERR-0001",
    task: "Buy 2kg carrots, 1kg kales, and 5kg potatoes at Nyeri Open Market.",
    customer: "John Mwangi",
    provider: "Samuel Kariuki",
    stage: "New",
    fee: 250
  },
  {
    id: "ERR-0002",
    task: "Pick up 2 loaves of bread and 3 packets of milk from Naivas Nyeri.",
    customer: "Peter Kamau",
    provider: "Samuel Kariuki",
    stage: "New",
    fee: 250
  },
  {
    id: "ERR-0003",
    task: "Quick chemist pickup of prescription medicine on Kimathi Way.",
    customer: "John Mwangi",
    provider: "Samuel Kariuki",
    stage: "Accepted",
    fee: 350
  },
  {
    id: "ERR-0004",
    task: "Deliver signed agricultural supply contract to county extension office.",
    customer: "Grace Wanjiru",
    provider: "Catherine Achieng",
    stage: "Underway",
    fee: 200
  },
  {
    id: "ERR-0005",
    task: "Queue for county parking permit renewal at municipal desk.",
    customer: "Peter Kamau",
    provider: "Faith Wambui",
    stage: "Awaiting confirm",
    fee: 350
  },
  {
    id: "ERR-0006",
    task: "Buy school stationery and exercise book covers at town bookshop.",
    customer: "Grace Wanjiru",
    provider: "Samuel Kariuki",
    stage: "Awaiting confirm",
    fee: 250
  },
  {
    id: "ERR-0007",
    task: "Purchase fresh farm supplies at Othaya market.",
    customer: "Lucy Njeri",
    provider: "Beatrice Wairimu",
    stage: "Awaiting confirm",
    fee: 220
  }
];
const CONFIRMED = {
  p1: [22, 22, 35, 22, 22, 35, 22, 22],
  // 202 - 135 paid = 85 owed
  p2: [20, 20, 20, 30, 20, 20],
  // 130
  p3: [30, 30, 30, 30, 30],
  // 150
  p4: [35, 35, 35, 35, 35],
  // 175
  p5: [25, 25, 25, 25, 25],
  // 125
  p6: [22, 22, 32, 22, 22],
  // 120 - 50 paid = 70 owed
  p7: [30, 30, 30, 30],
  // 120
  p8: [28, 28, 28, 28, 28],
  // 140
  p9: [40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40],
  // 480 (near limit)
  p10: [40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40],
  // 560 - 20 paid = 540 (blocked)
  p11: [],
  // brand-new provider, no errands yet
  p12: [20, 20, 30, 20, 20]
  // 110
};
const PROVIDERS = [
  {
    name: "Samuel Kariuki",
    area: "Nyeri CBD",
    service: "Shopping",
    status: "online",
    bucket: "healthy",
    express: "Standard",
    rating: 4,
    reviews: 5,
    owed: 85
  },
  {
    name: "Mary Nyambura",
    area: "Karatina",
    service: "Delivery",
    status: "online",
    bucket: "healthy",
    express: "Standard",
    rating: 3.8,
    reviews: 5,
    owed: 130
  },
  {
    name: "Joseph Ochieng",
    area: "Ruringu",
    service: "Document collection",
    status: "online",
    bucket: "healthy",
    express: "Standard",
    rating: 4.8,
    reviews: 4,
    owed: 150
  },
  {
    name: "Faith Wambui",
    area: "Kamakwa",
    service: "Queueing",
    status: "online",
    bucket: "healthy",
    express: "Admin approved",
    rating: 3.4,
    reviews: 5,
    owed: 175
  },
  {
    name: "Dennis Mutua",
    area: "Nyeri CBD",
    service: "Delivery",
    status: "online",
    bucket: "healthy",
    express: "Admin approved",
    rating: 4.8,
    reviews: 5,
    owed: 125
  },
  {
    name: "Beatrice Wairimu",
    area: "Othaya",
    service: "Shopping",
    status: "online",
    bucket: "healthy",
    express: "Express merit",
    rating: 4.6,
    reviews: 5,
    owed: 70
  },
  {
    name: "Kevin Githinji",
    area: "Mukurweini",
    service: "Queueing",
    status: "online",
    bucket: "decision",
    express: "Review pending",
    rating: 3.8,
    reviews: 4,
    owed: 120
  },
  {
    name: "Ann Muthoni",
    area: "Karatina",
    service: "Document collection",
    status: "online",
    bucket: "healthy",
    express: "Admin approved",
    rating: 4.6,
    reviews: 5,
    owed: 140
  },
  {
    name: "Brian Kibet",
    area: "Kamakwa",
    service: "Shopping",
    status: "offline",
    bucket: "limit",
    express: "Express merit",
    rating: 4.8,
    reviews: 5,
    owed: 480
  },
  {
    name: "Mercy Chebet",
    area: "Ruringu",
    service: "Delivery",
    status: "paused",
    bucket: "limit",
    express: "Standard",
    rating: 4.8,
    reviews: 5,
    owed: 540
  },
  {
    name: "Stephen Ndung'u",
    area: "Othaya",
    service: "Document collection",
    status: "online",
    bucket: "decision",
    express: "Standard",
    rating: 0,
    reviews: 0,
    owed: 0
  },
  {
    name: "Catherine Achieng",
    area: "Mukurweini",
    service: "Delivery",
    status: "online",
    bucket: "healthy",
    express: "Admin approved",
    rating: 4.8,
    reviews: 5,
    owed: 110
  }
];
const PROVIDER_GROUPS = [
  {
    id: "decision",
    title: "Needs a decision",
    hint: "Verification requests and brand-new providers"
  },
  {
    id: "limit",
    title: "Blocked or near limit",
    hint: "Commission owed at or above KES 400"
  },
  { id: "healthy", title: "Healthy", hint: "Active and within limits" }
];
const PSTATUS = {
  online: { label: "Online", color: "#10b981" },
  paused: { label: "Paused", color: "#f43f5e" },
  offline: { label: "Offline", color: "#78716c" }
};
const ACTIVITY_FILTERS = ["All", "Payments", "Errands"];
const ACTIVITY = [
  {
    time: "10:42",
    group: "Payments",
    kind: "ok",
    text: "M-Pesa settlement received",
    meta: "Samuel Kariuki \xB7 KES 135 commission"
  },
  {
    time: "10:31",
    group: "Errands",
    kind: "info",
    text: "ERR-0003 accepted",
    meta: "Samuel Kariuki"
  },
  {
    time: "09:58",
    group: "Errands",
    kind: "ok",
    text: "New 5\u2605 review",
    meta: "Lucy Njeri \u2192 Catherine Achieng"
  },
  {
    time: "09:20",
    group: "Payments",
    kind: "crit",
    text: "Commission block applied",
    meta: "Mercy Chebet \xB7 KES 540"
  },
  {
    time: "Mon",
    group: "Errands",
    kind: "violet",
    text: "Verification requested",
    meta: "Kevin Githinji \xB7 Express access"
  }
];
const KIND_COLOR = {
  ok: "#10b981",
  info: "#0ea5e9",
  warn: "#f59e0b",
  crit: "#f43f5e",
  violet: "#8b5cf6"
};
function SidebarBody() {
  return /* @__PURE__ */ jsxs(Fragment, { children: [
    /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3 px-2", children: [
      /* @__PURE__ */ jsx(
        "div",
        {
          className: "grid h-9 w-9 place-items-center rounded-xl text-[12px] font-extrabold tracking-tight text-white",
          style: {
            background: "linear-gradient(140deg, #fb7185, #9f1239)",
            boxShadow: "0 8px 20px -10px rgba(225,29,72,.8)"
          },
          children: "NEC"
        }
      ),
      /* @__PURE__ */ jsxs("div", { className: "leading-tight", children: [
        /* @__PURE__ */ jsx("p", { className: "text-sm font-semibold", children: "Nyeri Errands" }),
        /* @__PURE__ */ jsx("p", { className: "text-xs ink-3", children: "Connect \xB7 Admin" })
      ] })
    ] }),
    /* @__PURE__ */ jsx(
      "nav",
      {
        className: "mt-9 flex-1 space-y-7 overflow-y-auto pr-1",
        "aria-label": "Main",
        children: NAV.map((group) => /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("p", { className: "eyebrow mb-2 px-3", children: group.section }),
          /* @__PURE__ */ jsx("div", { className: "space-y-0.5", children: group.items.map((item) => {
            const inner = /* @__PURE__ */ jsxs(Fragment, { children: [
              /* @__PURE__ */ jsx(Icon, { name: item.icon }),
              /* @__PURE__ */ jsx("span", { className: "flex-1 text-left", children: item.label }),
              item.count != null && /* @__PURE__ */ jsx(
                "span",
                {
                  className: `num rounded-md px-1.5 py-0.5 text-xs ${item.alert ? "badge-alert" : "ink-3"}`,
                  children: item.count
                }
              )
            ] });
            if (item.off) {
              return /* @__PURE__ */ jsx(
                "span",
                {
                  className: "nav-btn off",
                  title: "Not built yet",
                  "aria-disabled": "true",
                  children: inner
                },
                item.id
              );
            }
            return /* @__PURE__ */ jsx(
              "a",
              {
                className: "nav-btn",
                href: item.href,
                "aria-current": item.current ? "page" : void 0,
                children: inner
              },
              item.id
            );
          }) })
        ] }, group.section))
      }
    ),
    /* @__PURE__ */ jsxs(
      "div",
      {
        className: "rounded-2xl p-4",
        style: {
          background: "var(--hover)",
          border: "1px solid var(--line-soft)"
        },
        children: [
          /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 text-crit", children: [
            /* @__PURE__ */ jsx(Icon, { name: "alert", size: 14 }),
            /* @__PURE__ */ jsx("p", { className: "eyebrow", style: { color: "inherit" }, children: "Policy reminder" })
          ] }),
          /* @__PURE__ */ jsx("p", { className: "mt-3 text-[13px] leading-relaxed ink-2", children: "Admin approval grants Express 30-minute access before 5 rated errands. Commission blocks lift on M-Pesa settlement." })
        ]
      }
    ),
    /* @__PURE__ */ jsxs("div", { className: "mt-5 flex items-center gap-3 px-2", children: [
      /* @__PURE__ */ jsx(Avatar, { name: "Wangari Maathai Admin", size: 32 }),
      /* @__PURE__ */ jsxs("div", { className: "min-w-0 leading-tight", children: [
        /* @__PURE__ */ jsx("p", { className: "truncate text-sm font-medium", children: "Wangari Maathai Admin" }),
        /* @__PURE__ */ jsx("p", { className: "text-xs ink-3", children: "Operations admin \xB7 Nyeri desk" })
      ] })
    ] })
  ] });
}
function TopBar({ theme, onTheme, onMenu, notify }) {
  const searchRef = useRef(null);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current && searchRef.current.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return /* @__PURE__ */ jsxs("header", { className: "topbar sticky top-0 z-10 flex h-16 items-center justify-between gap-4 px-6 lg:px-10", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex min-w-0 items-center gap-3 text-sm", children: [
      /* @__PURE__ */ jsx(
        "button",
        {
          className: "btn btn-ghost btn-icon lg:hidden",
          "aria-label": "Open navigation",
          onClick: onMenu,
          children: /* @__PURE__ */ jsx(Icon, { name: "menu" })
        }
      ),
      /* @__PURE__ */ jsx("span", { className: "ink-3 hidden sm:inline", children: "Operations" }),
      /* @__PURE__ */ jsx("span", { className: "ink-3 hidden sm:inline", children: "/" }),
      /* @__PURE__ */ jsx("span", { className: "font-medium", children: "Overview" })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2", children: [
      /* @__PURE__ */ jsxs("label", { className: "relative hidden md:block", children: [
        /* @__PURE__ */ jsx("span", { className: "sr-only", children: "Search errands or providers" }),
        /* @__PURE__ */ jsx(
          Icon,
          {
            name: "search",
            size: 15,
            className: "pointer-events-none absolute left-3 top-[11px] ink-3"
          }
        ),
        /* @__PURE__ */ jsx(
          "input",
          {
            ref: searchRef,
            className: "input",
            placeholder: "Search errands or providers"
          }
        ),
        /* @__PURE__ */ jsx("kbd", { className: "kbd", children: "\u2318K" })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "seg", role: "group", "aria-label": "Theme", children: [
        /* @__PURE__ */ jsx(
          "button",
          {
            "aria-pressed": theme === "light",
            "aria-label": "Light theme",
            title: "Light theme",
            onClick: () => onTheme("light"),
            children: /* @__PURE__ */ jsx(Icon, { name: "sun", size: 14 })
          }
        ),
        /* @__PURE__ */ jsx(
          "button",
          {
            "aria-pressed": theme === "dark",
            "aria-label": "Dark theme",
            title: "Dark theme",
            onClick: () => onTheme("dark"),
            children: /* @__PURE__ */ jsx(Icon, { name: "moon", size: 14 })
          }
        )
      ] }),
      /* @__PURE__ */ jsx(
        "button",
        {
          className: "btn btn-ghost btn-icon",
          "aria-label": "Notifications",
          onClick: () => notify("No new notifications"),
          children: /* @__PURE__ */ jsx(Icon, { name: "bell" })
        }
      ),
      /* @__PURE__ */ jsx("div", { className: "ml-1 hidden lg:block", children: /* @__PURE__ */ jsx(Avatar, { name: "Wangari Maathai Admin", size: 32 }) })
    ] })
  ] });
}
const LONG_DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Nairobi",
  weekday: "long",
  day: "numeric",
  month: "long"
});
const LIVE_CLOCK = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Nairobi",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false
});
function PageHeader({ onExport }) {
  const now = /* @__PURE__ */ new Date();
  return /* @__PURE__ */ jsxs("section", { className: "flex flex-col gap-5 md:flex-row md:items-end md:justify-between", children: [
    /* @__PURE__ */ jsxs("div", { children: [
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-2 text-sm ink-3", children: [
        /* @__PURE__ */ jsx(Icon, { name: "calendar", size: 14 }),
        " ",
        LONG_DATE.format(now),
        " \xB7 Nyeri County"
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "mt-2 flex flex-wrap items-center gap-3", children: [
        /* @__PURE__ */ jsx("h1", { className: "text-[28px] font-semibold leading-none tracking-tight", children: "Overview" }),
        /* @__PURE__ */ jsxs("span", { className: "tone tone-ok", children: [
          /* @__PURE__ */ jsxs("span", { className: "relative flex h-1.5 w-1.5", children: [
            /* @__PURE__ */ jsx("span", { className: "absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" }),
            /* @__PURE__ */ jsx("span", { className: "relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" })
          ] }),
          "Live \xB7 updated ",
          LIVE_CLOCK.format(now)
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsx("div", { className: "flex flex-wrap items-center gap-2", children: /* @__PURE__ */ jsxs("button", { className: "btn btn-ghost", onClick: onExport, children: [
      /* @__PURE__ */ jsx(Icon, { name: "download", size: 15 }),
      " Export"
    ] }) })
  ] });
}
function Kpis() {
  return /* @__PURE__ */ jsx(
    "section",
    {
      className: "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4",
      "aria-label": "Key figures",
      children: KPIS.map((k) => /* @__PURE__ */ jsxs("article", { className: "panel p-5", children: [
        /* @__PURE__ */ jsxs("div", { className: "flex items-start justify-between gap-3", children: [
          /* @__PURE__ */ jsx("p", { className: "text-[13px] ink-2", children: k.label }),
          /* @__PURE__ */ jsx(Sparkline, { data: k.spark, color: k.color })
        ] }),
        /* @__PURE__ */ jsxs("p", { className: "mt-4 flex items-baseline gap-2", children: [
          /* @__PURE__ */ jsx("span", { className: "num text-[26px] font-semibold tracking-tight", children: k.value }),
          k.unit && /* @__PURE__ */ jsx("span", { className: "text-sm ink-3", children: k.unit })
        ] }),
        /* @__PURE__ */ jsx(
          "p",
          {
            className: `mt-3 text-xs ${k.up === true ? "text-ok" : "ink-3"}`,
            children: k.delta
          }
        ),
        /* @__PURE__ */ jsx("p", { className: "mt-1 text-xs ink-3", children: k.note })
      ] }, k.label))
    }
  );
}
function PriorityQueue() {
  const [filter, setFilter] = useState("All");
  const [done, setDone] = useState({});
  const sev = PRIORITY_MAP[filter];
  const rows = PRIORITY.filter((p) => !sev || p.sev === sev);
  const openTotal = PRIORITY.filter((p) => !done[p.id]).length;
  const openFor = (f) => PRIORITY.filter(
    (p) => (!PRIORITY_MAP[f] || p.sev === PRIORITY_MAP[f]) && !done[p.id]
  ).length;
  return /* @__PURE__ */ jsxs("section", { className: "panel overflow-hidden", children: [
    /* @__PURE__ */ jsxs("div", { className: "panel-head", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("h2", { className: "panel-title", children: "Needs attention" }),
        /* @__PURE__ */ jsx("p", { className: "panel-sub", children: openTotal > 0 ? `${openTotal} open \xB7 ordered by urgency` : "All clear. Nothing needs action right now." })
      ] }),
      /* @__PURE__ */ jsxs("span", { className: "num text-sm ink-3", children: [
        PRIORITY.length - openTotal,
        " of ",
        PRIORITY.length,
        " handled"
      ] })
    ] }),
    /* @__PURE__ */ jsx(
      "div",
      {
        role: "tablist",
        "aria-label": "Filter by severity",
        className: "flex gap-1 overflow-x-auto px-4 pb-4",
        children: PRIORITY_FILTERS.map((f) => /* @__PURE__ */ jsxs(
          "button",
          {
            role: "tab",
            "aria-selected": filter === f,
            className: "chip",
            onClick: () => setFilter(f),
            children: [
              f,
              " ",
              /* @__PURE__ */ jsx("span", { className: "count", children: openFor(f) })
            ]
          },
          f
        ))
      }
    ),
    /* @__PURE__ */ jsxs(
      "ul",
      {
        className: "divide border-t",
        style: { borderColor: "var(--line)" },
        children: [
          rows.map((p) => {
            const finished = !!done[p.id];
            return /* @__PURE__ */ jsxs(
              "li",
              {
                className: `row flex items-center gap-4 px-6 py-4 stripe-${p.sev}`,
                children: [
                  /* @__PURE__ */ jsx(Avatar, { name: p.who }),
                  /* @__PURE__ */ jsxs(
                    "div",
                    {
                      className: `min-w-0 flex-1 ${finished ? "opacity-50" : ""}`,
                      children: [
                        /* @__PURE__ */ jsxs("p", { className: "flex flex-wrap items-baseline gap-x-2 text-sm", children: [
                          /* @__PURE__ */ jsx("span", { className: "font-medium", children: p.who }),
                          /* @__PURE__ */ jsx("span", { className: "ink-3", children: p.area })
                        ] }),
                        /* @__PURE__ */ jsx("p", { className: "mt-0.5 truncate text-sm ink-2", children: p.issue })
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsx("p", { className: "hidden text-right text-xs ink-3 md:block md:w-52", children: p.meta }),
                  /* @__PURE__ */ jsx(
                    "button",
                    {
                      disabled: finished,
                      onClick: () => setDone({ ...done, [p.id]: true }),
                      className: `btn btn-xs ${finished ? "btn-done" : p.primary ? "btn-primary" : "btn-ghost"}`,
                      children: finished ? /* @__PURE__ */ jsxs(Fragment, { children: [
                        /* @__PURE__ */ jsx(Icon, { name: "check", size: 12 }),
                        " ",
                        p.doneLabel
                      ] }) : p.action
                    }
                  )
                ]
              },
              p.id
            );
          }),
          rows.length === 0 && /* @__PURE__ */ jsx("li", { className: "px-6 py-8 text-center text-sm ink-3", children: "Nothing in this group." })
        ]
      }
    )
  ] });
}
function FeesChart() {
  const max = Math.max(...FEES.map((d) => d.value));
  const total = FEES.reduce((s, d) => s + d.value, 0);
  const avg = Math.round(total / FEES.length);
  const [hover, setHover] = useState(null);
  const pct = (v) => v / max * 100 + "%";
  return /* @__PURE__ */ jsxs("section", { className: "panel p-6", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex flex-wrap items-start justify-between gap-4", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("h2", { className: "panel-title", children: "Errand fees" }),
        /* @__PURE__ */ jsxs("p", { className: "panel-sub", children: [
          "Last 7 days \xB7 ",
          money(total),
          " in total"
        ] })
      ] }),
      /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-4 text-xs ink-3", children: [
        /* @__PURE__ */ jsxs("span", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ jsx(
            "span",
            {
              className: "h-px w-4",
              style: { borderTop: "1px dashed var(--text-3)" }
            }
          ),
          "Daily average"
        ] }),
        /* @__PURE__ */ jsxs("span", { className: "flex items-center gap-2", children: [
          /* @__PURE__ */ jsx(
            "span",
            {
              className: "h-2 w-2 rounded-sm",
              style: { background: "var(--accent)" }
            }
          ),
          "Today"
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsxs(
      "div",
      {
        className: "relative mt-8 h-56",
        role: "img",
        "aria-label": `Errand fees for the last 7 days. Daily average ${money(avg)}.`,
        children: [
          /* @__PURE__ */ jsxs("div", { className: "absolute inset-x-0 top-0 bottom-7 flex items-end gap-3", children: [
            FEES.map((d, i) => {
              const last = i === FEES.length - 1;
              const show = last || hover === i;
              return /* @__PURE__ */ jsxs(
                "div",
                {
                  className: "relative flex h-full flex-1 flex-col justify-end",
                  onMouseEnter: () => setHover(i),
                  onMouseLeave: () => setHover(null),
                  children: [
                    show && /* @__PURE__ */ jsx(
                      "span",
                      {
                        className: "num absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-xs font-medium",
                        style: { bottom: `calc(${pct(d.value)} + 8px)` },
                        children: money(d.value)
                      }
                    ),
                    /* @__PURE__ */ jsx(
                      "div",
                      {
                        className: "mx-auto w-full max-w-[56px] rounded-t-md transition-colors",
                        style: {
                          height: pct(d.value),
                          background: last ? "var(--accent)" : hover === i ? "var(--bar-hover)" : "var(--bar)"
                        }
                      }
                    )
                  ]
                },
                d.day
              );
            }),
            /* @__PURE__ */ jsx(
              "div",
              {
                className: "pointer-events-none absolute inset-x-0",
                style: {
                  bottom: pct(avg),
                  borderTop: "1px dashed var(--text-3)"
                },
                children: /* @__PURE__ */ jsxs("span", { className: "num absolute -top-5 left-0 text-xs ink-3", children: [
                  "Avg ",
                  shortK(avg)
                ] })
              }
            )
          ] }),
          /* @__PURE__ */ jsx("div", { className: "absolute inset-x-0 bottom-0 flex gap-3", children: FEES.map((d, i) => /* @__PURE__ */ jsx(
            "span",
            {
              className: `flex-1 text-center text-xs ${i === FEES.length - 1 ? "font-medium ink" : "ink-3"}`,
              children: d.day
            },
            d.day
          )) })
        ]
      }
    )
  ] });
}
function BookingStatus() {
  const total = BOOKINGS.reduce((s, b) => s + b.value, 0);
  const completed = Math.round(BOOKINGS[0].value / total * 100);
  return /* @__PURE__ */ jsxs("section", { className: "panel p-6", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex items-start justify-between gap-4", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("h2", { className: "panel-title", children: "Bookings by status" }),
        /* @__PURE__ */ jsxs("p", { className: "panel-sub", children: [
          total,
          " bookings this week"
        ] })
      ] }),
      /* @__PURE__ */ jsxs("span", { className: "num text-sm font-medium", children: [
        completed,
        "% completed"
      ] })
    ] }),
    /* @__PURE__ */ jsx(
      "div",
      {
        className: "mt-6 flex h-2.5 gap-0.5 overflow-hidden rounded-full",
        role: "img",
        "aria-label": "Booking status breakdown",
        children: BOOKINGS.map((b) => /* @__PURE__ */ jsx(
          "div",
          {
            style: {
              width: b.value / total * 100 + "%",
              background: b.color
            }
          },
          b.label
        ))
      }
    ),
    /* @__PURE__ */ jsx("ul", { className: "mt-6 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2", children: BOOKINGS.map((b) => /* @__PURE__ */ jsxs(
      "li",
      {
        className: "flex items-center justify-between gap-3 text-sm",
        children: [
          /* @__PURE__ */ jsxs("span", { className: "flex items-center gap-2.5 ink-2", children: [
            /* @__PURE__ */ jsx("span", { className: "dot", style: { background: b.color } }),
            b.label
          ] }),
          /* @__PURE__ */ jsxs("span", { className: "num", children: [
            /* @__PURE__ */ jsx("span", { className: "font-medium", children: b.value }),
            /* @__PURE__ */ jsxs("span", { className: "ml-2 text-xs ink-3", children: [
              Math.round(b.value / total * 100),
              "%"
            ] })
          ] })
        ]
      },
      b.label
    )) })
  ] });
}
function Commission() {
  const accrued = 5600, collected = 205, outstanding = 2085;
  const pct = Math.round(collected / accrued * 100);
  return /* @__PURE__ */ jsxs("section", { className: "cream flex h-full flex-col p-6", children: [
    /* @__PURE__ */ jsxs("div", { className: "flex items-center justify-between gap-3", children: [
      /* @__PURE__ */ jsx("p", { className: "eyebrow c-muted", children: "Commission \xB7 this week" }),
      /* @__PURE__ */ jsxs("span", { className: "num text-xs font-medium c-muted", children: [
        pct,
        "% collected"
      ] })
    ] }),
    /* @__PURE__ */ jsx("p", { className: "num mt-5 text-[34px] font-semibold leading-none tracking-tight", children: money(accrued) }),
    /* @__PURE__ */ jsx("p", { className: "mt-2 text-sm c-muted", children: "Accrued at 10% of errand fees" }),
    /* @__PURE__ */ jsxs(
      "div",
      {
        className: "mt-7 flex h-2.5 overflow-hidden rounded-full",
        style: { background: "rgba(42,29,26,.1)" },
        role: "img",
        "aria-label": `${pct}% collected`,
        children: [
          /* @__PURE__ */ jsx(
            "div",
            {
              style: { width: pct + "%", background: "var(--cream-ink)" }
            }
          ),
          /* @__PURE__ */ jsx(
            "div",
            {
              className: "flex-1",
              style: { background: "rgba(159,18,57,.55)" }
            }
          )
        ]
      }
    ),
    /* @__PURE__ */ jsxs("dl", { className: "c-line mt-6 grid grid-cols-2 gap-4 pt-6", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("dt", { className: "text-xs c-muted", children: "Collected" }),
        /* @__PURE__ */ jsx("dd", { className: "num mt-1 text-lg font-semibold", children: money(collected) })
      ] }),
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("dt", { className: "text-xs c-muted", children: "Outstanding" }),
        /* @__PURE__ */ jsx(
          "dd",
          {
            className: "num mt-1 text-lg font-semibold",
            style: { color: "#9f1239" },
            children: money(outstanding)
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ jsxs(
      "div",
      {
        className: "mt-auto rounded-xl p-4",
        style: { background: "rgba(42,29,26,.06)" },
        children: [
          /* @__PURE__ */ jsx("p", { className: "text-xs font-semibold", children: "Block threshold \xB7 KES 500" }),
          /* @__PURE__ */ jsx("p", { className: "mt-1 text-xs leading-relaxed c-muted", children: "Providers are blocked at KES 500 owed. Blocks lift automatically on M-Pesa settlement." })
        ]
      }
    )
  ] });
}
function Stepper({ stage }) {
  const idx = STAGES.indexOf(stage);
  return /* @__PURE__ */ jsxs(
    "div",
    {
      className: "flex items-center gap-3",
      "aria-label": `Stage ${idx + 1} of ${STAGES.length}: ${stage}`,
      children: [
        /* @__PURE__ */ jsx("div", { className: "flex gap-1", children: STAGES.map((s, i) => /* @__PURE__ */ jsx(
          "span",
          {
            className: "h-1.5 w-4 rounded-full",
            style: {
              background: i <= idx ? "var(--accent)" : "var(--bar)"
            }
          },
          s
        )) }),
        /* @__PURE__ */ jsx("span", { className: "text-[13px] ink-2", children: stage })
      ]
    }
  );
}
function LiveErrands() {
  const [stage, setStage] = useState("All");
  const rows = stage === "All" ? ERRANDS : ERRANDS.filter((e) => e.stage === stage);
  const countFor = (s) => s === "All" ? ERRANDS.length : ERRANDS.filter((e) => e.stage === s).length;
  const openFees = ERRANDS.reduce((s, e) => s + e.fee, 0);
  return /* @__PURE__ */ jsxs("section", { className: "panel overflow-hidden", children: [
    /* @__PURE__ */ jsxs("div", { className: "panel-head", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("h2", { className: "panel-title", children: "Live errands" }),
        /* @__PURE__ */ jsxs("p", { className: "panel-sub", children: [
          ERRANDS.length,
          " open \xB7 ",
          money(openFees),
          " in fees"
        ] })
      ] }),
      /* @__PURE__ */ jsxs("a", { className: "link", href: "errands.html", children: [
        "All errands ",
        /* @__PURE__ */ jsx(Icon, { name: "arrow", size: 14 })
      ] })
    ] }),
    /* @__PURE__ */ jsx(
      "div",
      {
        role: "tablist",
        "aria-label": "Filter by stage",
        className: "flex gap-1 overflow-x-auto px-4 pb-4",
        children: STAGE_TABS.map((s) => /* @__PURE__ */ jsxs(
          "button",
          {
            role: "tab",
            "aria-selected": stage === s,
            className: "chip",
            onClick: () => setStage(s),
            children: [
              s,
              " ",
              /* @__PURE__ */ jsx("span", { className: "count", children: countFor(s) })
            ]
          },
          s
        ))
      }
    ),
    /* @__PURE__ */ jsx(
      "div",
      {
        className: "overflow-x-auto border-t",
        style: { borderColor: "var(--line)" },
        children: /* @__PURE__ */ jsxs("table", { className: "w-full min-w-[720px]", children: [
          /* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
            /* @__PURE__ */ jsx("th", { className: "th", children: "Errand" }),
            /* @__PURE__ */ jsx("th", { className: "th", children: "Customer" }),
            /* @__PURE__ */ jsx("th", { className: "th", children: "Provider" }),
            /* @__PURE__ */ jsx("th", { className: "th", children: "Progress" }),
            /* @__PURE__ */ jsx("th", { className: "th text-right", children: "Fee" })
          ] }) }),
          /* @__PURE__ */ jsxs("tbody", { className: "divide", children: [
            rows.map((e) => /* @__PURE__ */ jsxs("tr", { className: "row", children: [
              /* @__PURE__ */ jsxs("td", { className: "td", children: [
                /* @__PURE__ */ jsx("p", { className: "num font-medium", children: e.id }),
                /* @__PURE__ */ jsx("p", { className: "mt-0.5 text-xs ink-3", children: e.task })
              ] }),
              /* @__PURE__ */ jsx("td", { className: "td ink-2", children: e.customer }),
              /* @__PURE__ */ jsx("td", { className: "td", children: e.provider ? /* @__PURE__ */ jsx("span", { className: "ink-2", children: e.provider }) : /* @__PURE__ */ jsxs("div", { className: "flex flex-col items-start gap-1", children: [
                /* @__PURE__ */ jsx("span", { className: "tone tone-info", children: "Awaiting choice" }),
                /* @__PURE__ */ jsxs("span", { className: "text-xs ink-3", children: [
                  e.matches,
                  " matches shown"
                ] })
              ] }) }),
              /* @__PURE__ */ jsx("td", { className: "td", children: /* @__PURE__ */ jsx(Stepper, { stage: e.stage }) }),
              /* @__PURE__ */ jsx("td", { className: "td num text-right font-medium", children: money(e.fee) })
            ] }, e.id)),
            rows.length === 0 && /* @__PURE__ */ jsx("tr", { children: /* @__PURE__ */ jsx("td", { className: "td ink-3", colSpan: 5, children: "No errands at this stage." }) })
          ] })
        ] })
      }
    )
  ] });
}
function ExpressTone({ value }) {
  const cls = value === "Active" || value === "Eligible" || value === "Admin approved" ? "tone-ok" : value === "Requested" || value === "4 of 5 rated" || value === "Express merit" || value === "Review pending" ? "tone-info" : value === "Below 4.0\u2605" ? "tone-crit" : "tone-mute";
  return /* @__PURE__ */ jsx("span", { className: `tone ${cls}`, children: value });
}
function Providers() {
  const online = PROVIDERS.filter((p) => p.status === "online").length;
  return /* @__PURE__ */ jsxs("section", { className: "panel overflow-hidden", children: [
    /* @__PURE__ */ jsxs("div", { className: "panel-head", children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("h2", { className: "panel-title", children: "Providers" }),
        /* @__PURE__ */ jsxs("p", { className: "panel-sub", children: [
          PROVIDERS.length,
          " total \xB7 ",
          online,
          " online now"
        ] })
      ] }),
      /* @__PURE__ */ jsxs("a", { className: "link", href: "providers.html", children: [
        "Full directory ",
        /* @__PURE__ */ jsx(Icon, { name: "arrow", size: 14 })
      ] })
    ] }),
    /* @__PURE__ */ jsx(
      "div",
      {
        className: "overflow-x-auto border-t",
        style: { borderColor: "var(--line)" },
        children: /* @__PURE__ */ jsxs("table", { className: "w-full min-w-[760px]", children: [
          /* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
            /* @__PURE__ */ jsx("th", { className: "th", children: "Provider" }),
            /* @__PURE__ */ jsx("th", { className: "th", children: "Status" }),
            /* @__PURE__ */ jsx("th", { className: "th", children: "Express" }),
            /* @__PURE__ */ jsx("th", { className: "th", children: "Rating" }),
            /* @__PURE__ */ jsx("th", { className: "th text-right", children: "Commission owed" })
          ] }) }),
          /* @__PURE__ */ jsx("tbody", { children: PROVIDER_GROUPS.map((g) => {
            const items = PROVIDERS.filter((p) => p.bucket === g.id);
            if (items.length === 0) return null;
            return [
              /* @__PURE__ */ jsx("tr", { className: "group-row", children: /* @__PURE__ */ jsx("td", { colSpan: 5, children: /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3 text-xs", children: [
                /* @__PURE__ */ jsx("span", { className: "font-semibold", children: g.title }),
                /* @__PURE__ */ jsx("span", { className: "num ink-3", children: items.length }),
                /* @__PURE__ */ jsxs("span", { className: "ink-3", children: [
                  "\xB7 ",
                  g.hint
                ] })
              ] }) }) }, g.id + "-h"),
              ...items.map((p) => {
                const st = PSTATUS[p.status];
                return /* @__PURE__ */ jsxs(
                  "tr",
                  {
                    className: "row",
                    style: {
                      borderBottom: "1px solid var(--line-soft)"
                    },
                    children: [
                      /* @__PURE__ */ jsx("td", { className: "td", children: /* @__PURE__ */ jsxs("div", { className: "flex items-center gap-3", children: [
                        /* @__PURE__ */ jsx(Avatar, { name: p.name, size: 34 }),
                        /* @__PURE__ */ jsxs("div", { className: "leading-tight", children: [
                          /* @__PURE__ */ jsx("p", { className: "font-medium", children: p.name }),
                          /* @__PURE__ */ jsx("p", { className: "mt-0.5 text-xs ink-3", children: p.area })
                        ] })
                      ] }) }),
                      /* @__PURE__ */ jsx("td", { className: "td", children: /* @__PURE__ */ jsxs("span", { className: "inline-flex items-center gap-2 ink-2", children: [
                        /* @__PURE__ */ jsx(
                          "span",
                          {
                            className: "dot",
                            style: { background: st.color }
                          }
                        ),
                        st.label
                      ] }) }),
                      /* @__PURE__ */ jsx("td", { className: "td", children: /* @__PURE__ */ jsx(ExpressTone, { value: p.express }) }),
                      /* @__PURE__ */ jsxs("td", { className: "td num", children: [
                        /* @__PURE__ */ jsxs("span", { className: "font-medium", children: [
                          p.rating.toFixed(1),
                          "\u2605"
                        ] }),
                        /* @__PURE__ */ jsxs("span", { className: "ml-2 text-xs ink-3", children: [
                          p.reviews,
                          " reviews"
                        ] })
                      ] }),
                      /* @__PURE__ */ jsx("td", { className: "td num text-right", children: p.owed === 0 ? /* @__PURE__ */ jsx("span", { className: "ink-3", children: "\u2014" }) : /* @__PURE__ */ jsx(
                        "span",
                        {
                          className: p.owed >= 500 ? "font-semibold text-crit" : "ink-2",
                          children: money(p.owed)
                        }
                      ) })
                    ]
                  },
                  p.name
                );
              })
            ];
          }) })
        ] })
      }
    )
  ] });
}
function Activity() {
  const [filter, setFilter] = useState("All");
  const rows = filter === "All" ? ACTIVITY : ACTIVITY.filter((a) => a.group === filter);
  return /* @__PURE__ */ jsxs("section", { className: "panel overflow-hidden", children: [
    /* @__PURE__ */ jsx("div", { className: "panel-head", children: /* @__PURE__ */ jsxs("div", { children: [
      /* @__PURE__ */ jsx("h2", { className: "panel-title", children: "Recent activity" }),
      /* @__PURE__ */ jsx("p", { className: "panel-sub", children: "Payments, errands and reviews" })
    ] }) }),
    /* @__PURE__ */ jsx(
      "div",
      {
        role: "tablist",
        "aria-label": "Filter activity",
        className: "flex gap-1 px-4 pb-3",
        children: ACTIVITY_FILTERS.map((f) => /* @__PURE__ */ jsx(
          "button",
          {
            role: "tab",
            "aria-selected": filter === f,
            className: "chip",
            onClick: () => setFilter(f),
            children: f
          },
          f
        ))
      }
    ),
    /* @__PURE__ */ jsxs(
      "ol",
      {
        className: "grid gap-1 border-t px-3 py-3 xl:grid-cols-2",
        style: { borderColor: "var(--line)" },
        children: [
          rows.map((a, i) => /* @__PURE__ */ jsxs("li", { className: "row flex gap-3 rounded-xl px-3 py-3", children: [
            /* @__PURE__ */ jsx(
              "span",
              {
                className: "dot mt-2",
                style: { background: KIND_COLOR[a.kind] }
              }
            ),
            /* @__PURE__ */ jsxs("div", { className: "min-w-0 flex-1", children: [
              /* @__PURE__ */ jsx("p", { className: "text-sm", children: a.text }),
              /* @__PURE__ */ jsx("p", { className: "mt-0.5 truncate text-xs ink-3", children: a.meta })
            ] }),
            /* @__PURE__ */ jsx("time", { className: "num shrink-0 text-xs ink-3", children: a.time })
          ] }, i)),
          rows.length === 0 && /* @__PURE__ */ jsx("li", { className: "px-3 py-6 text-sm ink-3", children: "No activity in this group." })
        ]
      }
    )
  ] });
}
function Footer() {
  return /* @__PURE__ */ jsxs(
    "footer",
    {
      className: "flex flex-col gap-2 border-t pt-6 text-xs ink-3 sm:flex-row sm:justify-between",
      style: { borderColor: "var(--line)" },
      children: [
        /* @__PURE__ */ jsx("p", { children: "Nyeri Errands Connect \xB7 Admin preview" }),
        /* @__PURE__ */ jsx("p", { children: "Sample data \xB7 figures are placeholders until the live data source is connected" })
      ]
    }
  );
}
function App() {
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState(null);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("nec-theme") || "light";
    } catch (e) {
      return "light";
    }
  });
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("nec-theme", theme);
    } catch (e) {
    }
  }, [theme]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  const notify = (text) => setToast({ text, id: Date.now() + Math.random() });
  return /* @__PURE__ */ jsxs("div", { className: "flex min-h-screen", children: [
    /* @__PURE__ */ jsx("aside", { className: "sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col sidebar px-4 py-6 lg:flex", children: /* @__PURE__ */ jsx(SidebarBody, {}) }),
    drawer && /* @__PURE__ */ jsxs(Fragment, { children: [
      /* @__PURE__ */ jsx(
        "div",
        {
          className: "scrim fixed inset-0 z-30 lg:hidden",
          onClick: () => setDrawer(false)
        }
      ),
      /* @__PURE__ */ jsxs("aside", { className: "sidebar fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col px-4 py-6 lg:hidden", children: [
        /* @__PURE__ */ jsx("div", { className: "mb-2 flex justify-end", children: /* @__PURE__ */ jsx(
          "button",
          {
            className: "btn btn-ghost btn-icon",
            "aria-label": "Close navigation",
            onClick: () => setDrawer(false),
            children: /* @__PURE__ */ jsx(Icon, { name: "x" })
          }
        ) }),
        /* @__PURE__ */ jsx(SidebarBody, {})
      ] })
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "min-w-0 flex-1", children: [
      /* @__PURE__ */ jsx(
        TopBar,
        {
          theme,
          onTheme: setTheme,
          onMenu: () => setDrawer(true),
          notify
        }
      ),
      /* @__PURE__ */ jsxs(
        "main",
        {
          id: "content",
          className: "mx-auto max-w-[1280px] space-y-8 px-6 py-8 lg:px-10",
          children: [
            /* @__PURE__ */ jsx(
              PageHeader,
              {
                onExport: () => notify("Export queued \xB7 overview as CSV")
              }
            ),
            /* @__PURE__ */ jsx(Kpis, {}),
            /* @__PURE__ */ jsx(PriorityQueue, {}),
            /* @__PURE__ */ jsxs("div", { className: "grid gap-6 xl:grid-cols-12", children: [
              /* @__PURE__ */ jsxs("div", { className: "flex min-w-0 flex-col gap-6 xl:col-span-8", children: [
                /* @__PURE__ */ jsx(FeesChart, {}),
                /* @__PURE__ */ jsx(BookingStatus, {})
              ] }),
              /* @__PURE__ */ jsx("div", { className: "xl:col-span-4", children: /* @__PURE__ */ jsx(Commission, {}) })
            ] }),
            /* @__PURE__ */ jsx(LiveErrands, {}),
            /* @__PURE__ */ jsx(Providers, {}),
            /* @__PURE__ */ jsx(Activity, {}),
            /* @__PURE__ */ jsx(Footer, {})
          ]
        }
      )
    ] }),
    /* @__PURE__ */ jsx("div", { className: "toast-wrap", role: "status", "aria-live": "polite", children: toast && /* @__PURE__ */ jsx("div", { className: "toast", children: toast.text }, toast.id) })
  ] });
}
ReactDOM.createRoot(document.getElementById("root")).render(/* @__PURE__ */ jsx(App, {}));
