import account from "./account";
import common from "./common";
import creative from "./creative";
import media from "./media";
import social from "./social";

const tr = { common, ...account, ...creative, ...social, ...media };

export default tr;
