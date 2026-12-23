// The public address, for example 'https://khalil.example'. Empty until the site is online:
// the build then leaves out the site map, canonical link and share picture.
export const siteUrl = 'https://tripleocta.dpdns.org';
export const cvUrl = './Khalil%20Al%20Zumot%20CV-2026_compressed.pdf';
// Khalil's own profiles; demo: true marks a placeholder link.
export const chessUrl = 'https://www.chess.com/member/kzumot';
// Notion lets only the /ebd/ address of a public page load inside a frame.
export const techStack = {
  url: 'https://energetic-wash-4ed.notion.site/Khalil-Tech-Stack-4c85fd55df374a42bb512548a47c2a85',
  frame: 'https://energetic-wash-4ed.notion.site/ebd/4c85fd55df374a42bb512548a47c2a85',
};
export const links = {
  github: { label: 'GitHub', url: 'https://github.com/Triple0cta', demo: false },
  linkedin: { label: 'LinkedIn', url: 'https://www.linkedin.com/in/khalilzumot', demo: false },
};
export const profile = {
  name: 'Khalil Al Zumot', role: 'Operations leader & systems thinker',
  email: 'kzumot.7@gmail.com', phone: '+962796936353', location: 'Amman, Jordan',
  bio: 'I connect people, processes, and technology to make work work better. With over 14 years in operations, I turn complex challenges into practical systems, clearer decisions, and room to grow.',
};
export const experience = [
  { company: 'AdKings Agency', role: 'Head of Agency Operations', dates: 'FEB 2022 — OCT 2025', text: 'Led daily operations, financial planning, automation, and performance reporting. Built an API-connected operations dashboard and documented departmental SOPs.', metric: '30% reduction in indirect costs' },
  { company: 'Kharabeesh', role: 'Digital Operations Manager', dates: 'JAN 2018 — APR 2021', text: 'Developed LINE LIVE revenue strategies, expanded KPI tracking, and improved digital performance reporting and team processes.', metric: '87% revenue increase within six months of launch' },
  { company: 'Middle East Internet Group', role: 'Website Operations Manager', dates: 'MAR 2015 — SEP 2017', text: 'Managed multi-channel acquisition, forecasting, inventory, and conversion optimization. Integrated operational systems through APIs.', metric: '30% growth in organic orders' },
  { company: 'Souq.com', role: 'Premium Content Operations', dates: 'MAR 2013 — MAR 2015', text: 'Promoted within a month to lead the products catalog. Coordinated content listing and pricing for the first White Friday, and managed departments and freelancers to deliver content a week ahead.', metric: '1 million products listed in 6 months' },
  { company: 'Nokia', role: 'Retail Merchandiser', dates: 'JAN 2010 — JAN 2013', text: 'Monitored market share and product pricing, supported merchandising, and provided technical support and software solutions.' },
];
export const skills = [
  { title: 'Operations & strategy', items: ['Strategic planning', 'Process optimization', 'OKRs & KPIs', 'SOPs', 'Team leadership'] },
  { title: 'Automation & intelligence', items: ['Workflow automation', 'API integration', 'Revenue operations (RevOps)', 'Dashboard development', 'Power BI', 'SQL (basic)'] },
  { title: 'Finance & growth', items: ['P&L management', 'Financial forecasting', 'Budget management'] },
  { title: 'The everyday toolkit', items: ['ClickUp', 'Monday.com', 'Asana', 'Notion', 'Airtable', 'Xero', 'QuickBooks', 'Google Analytics', 'Mixpanel'] },
];
export const projects = [
  { id: 'operations', name: 'Connecting the moving parts.', company: 'ADKINGS AGENCY', label: 'OPERATIONS & AUTOMATION', metric: '30%', metricLabel: 'lower indirect costs', color: 'blue', objective: 'Improve visibility, coordination, and efficiency across company operations.', role: 'Head of Agency Operations · Feb 2022 – Oct 2025', process: 'Connected administration and finance through APIs, created an operations dashboard, standardized departmental processes, and tracked workload and utilization.', outcome: 'The CV reports a 30% reduction in indirect costs, a 90% effective rate for automation and scorecard reporting, and 80–90% OKR achievement.', lesson: 'A shared view of performance connects day-to-day decisions with business goals.' },
  { id: 'growth', name: 'Turning engagement into growth.', company: 'KHARABEESH', label: 'DIGITAL OPERATIONS', metric: '87%', metricLabel: 'revenue increase', color: 'pink', objective: 'Build sustainable revenue and measure performance for LINE LIVE.', role: 'Digital Operations Manager · Jan 2018 – Apr 2021', process: 'Diversified revenue streams and broadened KPIs to include retention, session duration, and acquisition cost. Used digital marketing and engagement tactics to support performance.', outcome: 'The CV reports 87% revenue growth within six months of launch and 90,000 daily active users.', lesson: 'A broader measurement system can make growth easier to understand and act on.' },
  { id: 'commerce', name: 'Making commerce click.', company: 'MIDDLE EAST INTERNET GROUP', label: 'E-COMMERCE & ANALYTICS', metric: '92%', metricLabel: 'forecasting accuracy', color: 'green', objective: 'Improve acquisition quality, forecasting, and inventory efficiency.', role: 'Website Operations Manager · Mar 2015 – Sep 2017', process: 'Coordinated PPC, SEO, affiliates, email, and social channels. Analyzed market data, monitored demand, and built an integrated inventory system.', outcome: 'The CV reports 92% forecasting accuracy, 30% growth in organic orders, and an increase in inventory turnover from 60% to 80%.', lesson: 'Acquisition and inventory decisions benefit from being part of one operating picture.' },
];
/** Every case study in the order shown: those from content/case-studies/ first, then the CV summaries above. */
export const inOrder = moreProjects => [...moreProjects, ...projects].map((project, index) => ({ ...project, number: String(index + 1).padStart(2, '0') }));
export const rooms = [
  { id: 'about', number: '01', name: 'The front door', subtitle: 'A proper introduction', badge: 'First hello', icon: '✳', x: 18, y: 72 },
  { id: 'skills', number: '02', name: 'The bookshelf', subtitle: 'What makes things work', badge: 'Systems thinker', icon: '⌘', x: 23, y: 35 },
  { id: 'work', number: '03', name: 'The whiteboard', subtitle: 'Ideas, put into practice', badge: 'The deep diver', icon: '↗', x: 51, y: 32 },
  { id: 'experience', number: '04', name: 'The filing cabinets', subtitle: 'A few chapters of my career', badge: 'Career archivist', icon: '▤', x: 78, y: 67 },
  { id: 'library', number: '05', name: 'The computer', subtitle: 'CV, mail, blog & links', badge: 'Curious mind', icon: '▥', x: 80, y: 29 },
  { id: 'contact', number: '06', name: 'The sofa', subtitle: 'Good things start with hello', badge: 'Open doors', icon: '☕', x: 49, y: 76 },
];
