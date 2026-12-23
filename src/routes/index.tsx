import { createFileRoute } from "@tanstack/react-router";
import { BookingPage } from "@/components/booking-page";
import { WelcomePage } from "@/components/welcome/welcome-page";
import { isWelcomeHost } from "@/lib/welcome-host";
import { resolveWelcome } from "@/lib/welcome-host.functions";

export const Route = createFileRoute("/")({
  loader: async () => {
    if (typeof window !== "undefined") return { welcome: isWelcomeHost(window.location.host) };
    return resolveWelcome();
  },
  head: ({ loaderData }) => ({
    meta: loaderData?.welcome
      ? [
          { title: "Family Intake | Wholesome Haven Senior Living" },
          {
            name: "description",
            content:
              "Wellness-centered care for a life well lived. Please fill out this form so we can care for your loved one and stay in compliance with state regulations.",
          },
        ]
      : [
          { title: "Book a Private Tour | Wholesome Haven Senior Living" },
          {
            name: "description",
            content:
              "Book a private tour of Wholesome Haven Senior Living in Spring Valley, CA.",
          },
        ],
  }),
  component: Home,
});

function Home() {
  const { welcome } = Route.useLoaderData();
  return welcome ? <WelcomePage /> : <BookingPage />;
}
