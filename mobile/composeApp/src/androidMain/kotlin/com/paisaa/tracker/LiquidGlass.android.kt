package com.paisaa.tracker.ui

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp

// Lens shader: inside a rounded rectangle, samples the backdrop displaced along the inward surface normal,
// strongest at the rim (a thick glass edge bends light), with a small per-channel offset (dispersion),
// optional magnification around the centre, and a saturation lift (vibrancy).
private const val LENS = """
uniform shader content;
uniform float2 size;
uniform float radius;
uniform float depth;
uniform float band;
uniform float magnify;

float sdf(float2 p) {
    float2 h = size * 0.5;
    float2 q = abs(p - h) - (h - radius);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}

half4 main(float2 p) {
    float d = sdf(p);
    float e = 1.0;
    float2 n = normalize(float2(sdf(p + float2(e, 0)) - sdf(p - float2(e, 0)),
                                sdf(p + float2(0, e)) - sdf(p - float2(0, e))) + 1e-5);
    float t = clamp(1.0 + d / band, 0.0, 1.0);          // 0 in the flat middle, 1 at the rim
    float bend = depth * t * t * t;
    float2 c = size * 0.5;
    float2 base = c + (p - c) / magnify;
    float2 off = n * bend;
    half r = content.eval(base - off * 1.06).r;
    half g = content.eval(base - off).g;
    half b = content.eval(base - off * 0.94).b;
    half3 col = half3(r, g, b);
    half l = dot(col, half3(0.299, 0.587, 0.114));
    col = clamp(mix(half3(l), col, 1.25), 0.0, 1.0);    // vibrancy
    return half4(col, 1.0);
}
"""

@Composable
actual fun LiquidLens(backdrop: Backdrop, cornerRadius: Dp, refraction: Dp, blur: Dp, magnify: Float, modifier: Modifier) {
    var pos by remember { mutableStateOf(Offset.Zero) }
    val density = LocalDensity.current
    val shader = remember { if (Build.VERSION.SDK_INT >= 33) RuntimeShader(LENS) else null }
    Canvas(
        modifier
            .onGloballyPositioned { pos = it.positionInRoot() }
            .graphicsLayer {
                clip = true
                shape = RoundedCornerShape(cornerRadius)
                if (Build.VERSION.SDK_INT >= 33 && shader != null && size.width > 0f) {
                    renderEffect = lensEffect(shader, size.width, size.height,
                        minOf(with(density) { cornerRadius.toPx() }, size.minDimension / 2),
                        with(density) { refraction.toPx() }, size.minDimension * 0.45f, magnify,
                        with(density) { blur.toPx() }).asComposeRenderEffect()
                } else if (size.width > 0f) {
                    // pre-Android 13: no runtime shaders; frosted fallback
                    renderEffect = RenderEffect.createBlurEffect(40f, 40f, Shader.TileMode.CLAMP).asComposeRenderEffect()
                }
            },
    ) {
        val o = pos - backdrop.origin
        translate(-o.x, -o.y) { drawLayer(backdrop.layer) }
    }
}

@RequiresApi(33)
private fun lensEffect(shader: RuntimeShader, w: Float, h: Float, radius: Float, depth: Float, band: Float, magnify: Float, blur: Float): RenderEffect {
    shader.setFloatUniform("size", w, h)
    shader.setFloatUniform("radius", radius)
    shader.setFloatUniform("depth", depth)
    shader.setFloatUniform("band", band)
    shader.setFloatUniform("magnify", magnify)
    val lens = RenderEffect.createRuntimeShaderEffect(shader, "content")
    return if (blur > 0.5f) RenderEffect.createChainEffect(lens, RenderEffect.createBlurEffect(blur, blur, Shader.TileMode.CLAMP)) else lens
}
