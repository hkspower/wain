import type { Metadata } from "next";
import RaceClient from "./RaceClient";
import StartupSplash from "./StartupSplash";

export const metadata: Metadata = {
  title: { absolute: "Night Racers — متسابقو الليل" },
  description:
    "Night Racers: midnight battles on the Gulf Road. Flash your headlights, drain a rival's spirit, and become King of Gulf Road.",
};

export default function RacePage() {
  return (
    <>
      <StartupSplash />
      <RaceClient />
    </>
  );
}
