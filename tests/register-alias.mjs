import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

const libRoot = path.resolve(process.cwd(), "src/lib");

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("$lib/")) {
      const target = path.join(libRoot, specifier.slice(5));
      return { url: pathToFileURL(target).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
