package com.religionapps.scriptureyear;

import java.util.Locale;

/** Content types for the app's own files, as the WebView needs them. */
final class AssetTypes {
    private AssetTypes() {}

    /**
     * The content type for a file the system may not know: the voice runtime's module (.mjs) must be served as
     * JavaScript and its WebAssembly as application/wasm, or the WebView refuses them. Null: let the system guess.
     */
    static String mimeFor(String path) {
        String p = path.toLowerCase(Locale.ROOT);
        if (p.endsWith(".mjs") || p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".json") || p.endsWith(".webmanifest")) return "application/json";
        if (p.endsWith(".onnx") || p.endsWith(".bin")) return "application/octet-stream";
        return null;
    }
}
