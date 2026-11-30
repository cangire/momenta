import type { Shape } from "@/lib/i18n";
import type tr from "@/locales/tr";

import account from "./account";
import common from "./common";
import creative from "./creative";
import media from "./media";
import social from "./social";

const en: Shape<typeof tr> = { common, ...account, ...creative, ...social, ...media };

export default en;
