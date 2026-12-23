import Link from "next/link";
import { PanelPage } from "@/components/site/Panel";

export default function NotFound() {
  return (
    <PanelPage
      chip="404"
      title="Nothing hanging here"
      lede="This page does not exist. To look at a stocking, enter its wallet address on the home page."
      head={
        <Link href="/" className="sk-btn">
          Home
        </Link>
      }
    />
  );
}
