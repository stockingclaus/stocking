import { SkyStars } from "@/components/scene/SkyStars";

/* The scene behind every page: the project's illustration of the porch with the stocking (globals.css, .stocking-scene). */
export function NightScene() {
  return (
    <>
      <div className="stocking-scene" />
      <SkyStars seed={1225} />
    </>
  );
}
