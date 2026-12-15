package com.religionapps.scriptureyear;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class AssetTypesTest {
    @Test
    public void voiceRuntimeFilesGetTypesTheWebViewAccepts() {
        assertEquals("text/javascript", AssetTypes.mimeFor("assets/ort-wasm-simd-threaded-DN_1uOdW.mjs"));
        assertEquals("text/javascript", AssetTypes.mimeFor("assets/voice.worker-DZh9450f.js"));
        assertEquals("application/wasm", AssetTypes.mimeFor("assets/ort-wasm-simd-threaded-qh98TCA_.WASM"));
        assertEquals("application/json", AssetTypes.mimeFor("voice/ph/GEN.json"));
        assertEquals("application/octet-stream", AssetTypes.mimeFor("voice/kitten-nano.onnx"));
        assertEquals("application/octet-stream", AssetTypes.mimeFor("voice/voices.bin"));
        assertNull(AssetTypes.mimeFor("index.html"));
        assertNull(AssetTypes.mimeFor("icon-192.png"));
    }
}
