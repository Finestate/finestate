// The ETFs you can track, grouped the way you think about them: by industry
// first, because that is how the news arrives, then a few by type at the end
// for the broad and the growth and income ones.
//
// Picking an ETF is a way of naming a basket of companies without having to
// type the companies. The holdings behind each one are worked out separately
// and cached; this file is only the menu.
//
// Adding one is a single line. Keep the ticker right, because it is the key
// everything else hangs off.

export const GROUPS = [
  {
    group: "AI",
    funds: [
      { ticker: "AIQ", name: "Global X Artificial Intelligence and Technology" },
      { ticker: "BOTZ", name: "Global X Robotics and Artificial Intelligence" },
      { ticker: "IRBO", name: "iShares Robotics and Artificial Intelligence" },
    ],
  },
  {
    group: "Semiconductors",
    funds: [
      { ticker: "SMH", name: "VanEck Semiconductor" },
      { ticker: "SOXX", name: "iShares Semiconductor" },
      { ticker: "XSD", name: "SPDR S&P Semiconductor" },
      { ticker: "PSI", name: "Invesco Semiconductors" },
    ],
  },
  {
    group: "Software",
    funds: [
      { ticker: "IGV", name: "iShares Expanded Tech-Software" },
      { ticker: "XSW", name: "SPDR S&P Software and Services" },
    ],
  },
  {
    group: "Cloud and data centres",
    funds: [
      { ticker: "SKYY", name: "First Trust Cloud Computing" },
      { ticker: "WCLD", name: "WisdomTree Cloud Computing" },
      { ticker: "CLOU", name: "Global X Cloud Computing" },
    ],
  },
  {
    group: "Cybersecurity",
    funds: [
      { ticker: "CIBR", name: "First Trust Nasdaq Cybersecurity" },
      { ticker: "HACK", name: "Amplify Cybersecurity" },
      { ticker: "BUG", name: "Global X Cybersecurity" },
    ],
  },
  {
    group: "Robotics and automation",
    funds: [
      { ticker: "ROBO", name: "Robo Global Robotics and Automation" },
      { ticker: "ARKQ", name: "ARK Autonomous Technology and Robotics" },
    ],
  },
  {
    group: "Autonomous and EV",
    funds: [
      { ticker: "DRIV", name: "Global X Autonomous and Electric Vehicles" },
      { ticker: "IDRV", name: "iShares Self-Driving EV and Tech" },
      { ticker: "LIT", name: "Global X Lithium and Battery Tech" },
      { ticker: "KARS", name: "KraneShares Electric Vehicles and Future Mobility" },
    ],
  },
  {
    group: "Defence tech",
    funds: [
      { ticker: "ITA", name: "iShares US Aerospace and Defense" },
      { ticker: "XAR", name: "SPDR S&P Aerospace and Defense" },
      { ticker: "PPA", name: "Invesco Aerospace and Defense" },
      { ticker: "SHLD", name: "Global X Defense Tech" },
    ],
  },
  {
    group: "Space",
    funds: [
      { ticker: "ARKX", name: "ARK Space Exploration and Innovation" },
      { ticker: "UFO", name: "Procure Space" },
    ],
  },
  {
    group: "Fintech",
    funds: [
      { ticker: "FINX", name: "Global X FinTech" },
      { ticker: "ARKF", name: "ARK Fintech Innovation" },
      { ticker: "IPAY", name: "Amplify Digital Payments" },
    ],
  },
  {
    group: "Biotech and health tech",
    funds: [
      { ticker: "IBB", name: "iShares Biotechnology" },
      { ticker: "XBI", name: "SPDR S&P Biotech" },
      { ticker: "ARKG", name: "ARK Genomic Revolution" },
      { ticker: "IHI", name: "iShares US Medical Devices" },
    ],
  },
  {
    group: "Clean energy and grid",
    funds: [
      { ticker: "ICLN", name: "iShares Global Clean Energy" },
      { ticker: "TAN", name: "Invesco Solar" },
      { ticker: "QCLN", name: "First Trust Clean Energy" },
      { ticker: "GRID", name: "First Trust Clean Edge Smart Grid" },
    ],
  },
  {
    group: "Internet and platforms",
    funds: [
      { ticker: "FDN", name: "First Trust Dow Jones Internet" },
      { ticker: "XLC", name: "Communication Services Select Sector SPDR" },
      { ticker: "SOCL", name: "Global X Social Media" },
      { ticker: "ARKW", name: "ARK Next Generation Internet" },
    ],
  },

  // The rest are not an industry. They are a way of holding the market.
  {
    group: "Broad market",
    funds: [
      { ticker: "SPY", name: "SPDR S&P 500" },
      { ticker: "QQQ", name: "Invesco Nasdaq 100" },
      { ticker: "VTI", name: "Vanguard Total Stock Market" },
      { ticker: "IWM", name: "iShares Russell 2000" },
      { ticker: "XLK", name: "Technology Select Sector SPDR" },
    ],
  },
  {
    group: "Growth",
    funds: [
      { ticker: "VUG", name: "Vanguard Growth" },
      { ticker: "IWF", name: "iShares Russell 1000 Growth" },
      { ticker: "SCHG", name: "Schwab US Large-Cap Growth" },
      { ticker: "ARKK", name: "ARK Innovation" },
    ],
  },
  {
    group: "Income",
    funds: [
      { ticker: "SCHD", name: "Schwab US Dividend Equity" },
      { ticker: "VYM", name: "Vanguard High Dividend Yield" },
      { ticker: "NOBL", name: "ProShares S&P 500 Dividend Aristocrats" },
      { ticker: "JEPI", name: "JPMorgan Equity Premium Income" },
    ],
  },
];

export default function handler(request, response) {
  response.status(200).json({
    groups: GROUPS,
    count: GROUPS.reduce((n, g) => n + g.funds.length, 0),
  });
}
