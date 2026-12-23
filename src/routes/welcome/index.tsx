import { createFileRoute } from "@tanstack/react-router";
import { WelcomePage } from "@/components/welcome/welcome-page";

export const Route = createFileRoute("/welcome/")({
  component: WelcomePage,
  head: () => ({
    meta: [
      { title: "Family Intake | Wholesome Haven Senior Living" },
      {
        name: "description",
        content:
          "Wellness-centered care for a life well lived. Share a few details so Wholesome Haven can prepare your loved one's admission paperwork.",
      },
    ],
  }),
});
