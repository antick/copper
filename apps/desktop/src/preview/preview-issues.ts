import { localDay } from "../../shared/local-day";
import { addDays } from "../../shared/repeat";

/** Issues that show plans, sub-issues, repeats and work by programs. */
export function previewIssues(): [string, string][] {
  const today = localDay();
  const day = (days: number) => addDays(today, days);
  const at = new Date(Date.now() - 600_000).toISOString();
  const issue = (
    number: number,
    title: string,
    fields: Record<string, unknown>,
    body = "",
  ): [string, string] => [
    `.copper/tasks/issues/DEMO-${number}.md`,
    `---\ntype: issue\nid: DEMO-${number}\n${Object.entries({
      status: "todo",
      priority: "medium",
      project: "website",
      rank: `C${number}`,
      created: at,
      updated: at,
      ...fields,
    })
      .map(([key, value]) =>
        typeof value === "object"
          ? `${key}: ${JSON.stringify(value)}`
          : `${key}: ${value}`,
      )
      .join("\n")}\n---\n\n# ${title}\n\n${body}`,
  ];
  return [
    [
      ".copper/tasks/projects/website.md",
      "---\ntype: project\nid: website\nstatus: started\nreview: every 2 weeks\n---\n\n# Website\n",
    ],
    issue(3, "Launch the new site", {
      status: "in_progress",
      priority: "high",
      labels: ["web"],
      planned: today,
      due: day(12),
    }),
    issue(4, "Pick the photos", {
      status: "done",
      parent: "DEMO-3",
      labels: ["design"],
    }),
    issue(5, "Write the home page", {
      status: "in_progress",
      priority: "high",
      parent: "DEMO-3",
      labels: ["web"],
      planned: day(-1),
      due: day(7),
      claimed_by: "Writing helper",
      claimed_at: at,
      waiting: {
        kind: "question",
        text: "Which photo goes at the top of the page?",
        options: ["The coast path", "The harbor", "No photo"],
        by: "Writing helper",
        at,
      },
    }),
    issue(6, "Check it on phones", {
      parent: "DEMO-3",
      blocked_by: ["DEMO-5"],
      labels: ["web"],
      planned: day(8),
      due: day(10),
    }),
    issue(
      7,
      "Send the newsletter",
      {
        planned: day(1),
        due: day(3),
        repeat: "every month on the last day",
        estimate: 45,
      },
      "- [x] Choose three stories\n- [ ] Add the photos\n- [ ] Send a test\n",
    ),
    issue(8, "Update the travel rules", {
      status: "in_review",
      priority: "low",
      waiting: {
        kind: "review",
        text: "Ready to check. The new limits are in the second table.",
        by: "Writing helper",
        at,
      },
    }),
  ];
}
