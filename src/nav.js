import { Bookmark, Bot, CalendarDays, CreditCard, FileText, KeyRound, Landmark, Leaf, Receipt, Shield, Users, Wallet } from "lucide-react";
import BullIcon from "./BullIcon.jsx";

// Sidebar sections. A section with `children` is an accordion; without, a direct page.
export const NAV = [
  // Planning heads the sidebar. Daily keeps its old route id so access lists still match.
  {
    id: "planning",
    name: "Planning",
    icon: CalendarDays,
    children: [
      { id: "admin/planning", name: "Daily", icon: CalendarDays },
      { id: "hw", name: "HW", icon: Leaf },
    ],
  },
  {
    id: "admin",
    name: "Admin",
    icon: Shield,
    children: [
      // The user's own prompts for Claude, ready to copy.
      { id: "admin/ai-control", name: "AI control", icon: Bot },
      // Links that used to live in Chrome; each opens in a new tab.
      { id: "bookmarks", name: "Bookmarks", icon: Bookmark },
      { id: "admin/legal-documents", name: "Legal documents", icon: FileText },
      { id: "admin/logins", name: "Logins", icon: KeyRound },
      { id: "admin/users", name: "Users", icon: Users },
      // Always last: the pages outside services ask us to have, gathered on one page.
      { id: "admin/integrations", name: "(Required)" },
    ],
  },
  // Costs: Cash flow and Site costs; both keep their old route ids so access lists still match.
  {
    id: "costs",
    name: "Costs",
    icon: CreditCard,
    children: [
      { id: "costs/monthly", name: "Cash flow", icon: CreditCard },
      // Tax optimising (route id kept as tax-planning).
      { id: "tax-planning", name: "Tax optimising", icon: Landmark },
      { id: "admin/site-running-costs", name: "Site costs", icon: Receipt },
    ],
  },
  // Assets opens onto its pages; Overview keeps the old route id so access lists still match.
  {
    id: "assets",
    name: "Assets",
    icon: Wallet,
    children: [
      { id: "assets/snapshot", name: "Overview" },
      { id: "assets/estate", name: "Estate management" },
    ],
  },
  // Investing stands on its own with its own pages; Knowledge is the Intel board.
  {
    id: "investing",
    name: "Investing",
    icon: BullIcon,
    children: [
      // The custom calculators from the planning sheet head the section.
      { id: "investing/calculations", name: "Calculations" },
      { id: "investing/funnel", name: "Funnel" },
    ],
  },
];
