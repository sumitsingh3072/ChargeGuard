import { History, Inbox, Plug, ScrollText, Settings } from "lucide-react";

/** Main navigation, used by the sidebar and the phone tab bar. */
export const links = [
  { href: "/dashboard", name: "Disputes", icon: Inbox },
  { href: "/activity", name: "Activity", icon: History },
  { href: "/policies", name: "Policies", icon: ScrollText },
  { href: "/connections", name: "Connections", icon: Plug },
  { href: "/settings", name: "Settings", icon: Settings },
];
