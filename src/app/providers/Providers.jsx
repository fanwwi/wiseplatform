"use client";

import { WiseStateRoot } from "../admin/context/AdminContext";

export default function Providers({ children }) {
  return <WiseStateRoot>{children}</WiseStateRoot>;
}
