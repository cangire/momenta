import type { Shape } from "@/lib/i18n";
import type tr from "@/locales/tr/common";

const common: Shape<typeof tr> = {
  cancel: "Cancel",
  ok: "OK",
  save: "Save",
  delete: "Delete",
  edit: "Edit",
  close: "Close",
  send: "Send",
  share: "Share",
  retry: "Try again",
  continue: "Continue",
  yes: "Yes",
  no: "No",
  error: "Error",
  errorGeneric: "Something went wrong.",
  loading: "Loading…",
  seeAll: "See all",
  more: "More",
  search: "Search",
  report: "Report",
  done: "Done",
  dailyLimit: "You\u2019ve reached today\u2019s limit; try again tomorrow.",
};

export default common;
