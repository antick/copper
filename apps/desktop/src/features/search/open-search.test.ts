import { expect, it } from "vitest";
import { tagQuery } from "@/features/search/open-search";
import { parseNoteQuery } from "../../../shared/note-query";

it.each(["work/clients", "deep work", "a=b", "Straße"])(
  "searches for the whole tag %s",
  (tag) => {
    expect(parseNoteQuery(tagQuery(tag))).toEqual({
      groups: [[{ kind: "tag", not: false, value: tag }]],
      unread: [],
    });
  },
);
