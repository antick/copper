import { EditorState, Prec, type StateField } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  keymap,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";

/** Text that Copper can add at the cursor, shown faintly until it is taken. */
export interface Offer {
  /** Where it shows and goes. */
  at: number;
  insert: string;
  /** What screen readers hear, such as `Answer 360`. */
  label: string;
}

function take(view: EditorView, offer: Offer) {
  const { main } = view.state.selection;
  view.dispatch({
    changes: { from: offer.at, insert: offer.insert },
    // A click can add text away from the cursor, which then stays in place.
    ...(main.empty && main.head === offer.at
      ? { selection: { anchor: offer.at + offer.insert.length } }
      : {}),
    userEvent: "input.complete",
    scrollIntoView: true,
  });
  view.focus();
}

class OfferWidget extends WidgetType {
  constructor(private readonly offer: Offer) {
    super();
  }
  eq(other: OfferWidget) {
    return (
      other.offer.at === this.offer.at &&
      other.offer.insert === this.offer.insert
    );
  }
  toDOM(view: EditorView) {
    const ghost = document.createElement("span");
    ghost.className = "cm-copper-offer";
    // It is announced below. A screen reader must not read it as note text.
    ghost.setAttribute("aria-hidden", "true");
    ghost.title = "Click or press Tab to add";
    ghost.textContent = this.offer.insert;
    ghost.addEventListener("mousedown", (event) => {
      event.preventDefault();
      take(view, this.offer);
    });
    return ghost;
  }
  ignoreEvent() {
    return true;
  }
}

/** Shows the offer that a field holds. Tab takes it when the cursor is there. */
export function showOffers(field: StateField<Offer | null>) {
  const current = (state: EditorState) =>
    state.readOnly ? null : state.field(field);
  return [
    EditorView.decorations.compute([field, EditorState.readOnly], (state) => {
      const offer = current(state);
      return offer
        ? Decoration.set(
            Decoration.widget({
              widget: new OfferWidget(offer),
              side: 1,
            }).range(offer.at),
          )
        : Decoration.none;
    }),
    Prec.high(
      keymap.of([
        {
          key: "Tab",
          run: (view) => {
            const offer = current(view.state);
            const { main } = view.state.selection;
            if (!offer || !main.empty || main.head !== offer.at) return false;
            take(view, offer);
            return true;
          },
        },
      ]),
    ),
    ViewPlugin.fromClass(
      class {
        region = document.createElement("div");
        constructor(view: EditorView) {
          this.region.className = "cm-announced";
          this.region.setAttribute("aria-live", "polite");
          view.dom.append(this.region);
        }
        update(update: ViewUpdate) {
          const offer = current(update.state);
          const ready = offer?.at === update.state.selection.main.head;
          const said =
            offer && ready ? `${offer.label}. Press Tab to add.` : "";
          if (this.region.textContent !== said) this.region.textContent = said;
        }
        destroy() {
          this.region.remove();
        }
      },
    ),
  ];
}
