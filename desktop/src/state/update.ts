import { createStore } from "~/lib/store";

const update = createStore<UpdateState>({ status: "off", current: "" });
void window.desktop?.getUpdate().then(update.set);
window.desktop?.onUpdate(update.set);

export const useUpdate = () => update.use();
