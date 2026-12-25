import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pin } from "lucide-react";
import { showNotice } from "@/components/shell/notice";
import { IconButton } from "@/components/ui/icon-button";
import { Tooltip } from "@/components/ui/tooltip";
import { copper } from "@/lib/copper";

const KEY = ["stay-on-top"] as const;

/** Whether the window stays above others. It ends when Copper closes. */
export function useStayOnTop() {
  const client = useQueryClient();
  const state = useQuery({
    queryKey: KEY,
    queryFn: () => copper.system.stayOnTop(),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const on = state.data === true;
  return {
    on,
    toggle: async () => {
      const now = await copper.system.stayOnTop(!on);
      client.setQueryData(KEY, now);
      if (!on && !now)
        showNotice({
          text: "Your desktop doesn’t let apps stay on top. Its own window menu may.",
        });
    },
  };
}

export function StayOnTopButton() {
  const { on, toggle } = useStayOnTop();
  return (
    <Tooltip content={on ? "Stop staying on top" : "Stay on top"}>
      <IconButton
        label="Stay on top of other windows"
        aria-pressed={on}
        onClick={() => void toggle()}
      >
        <Pin size={16} strokeWidth={1.75} fill={on ? "currentColor" : "none"} />
      </IconButton>
    </Tooltip>
  );
}
