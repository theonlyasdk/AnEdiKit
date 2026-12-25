// Image & AI Processing Command Builders Module
import { getLastImageAiOutDir } from "./storage.js";
import { readOpt, readSelectOpt, readBoolOpt } from "./commands/path_helpers.js";

export function resolveImageAiDestinationPath(defaultFileName, settings = {}, inputFile = "", options = null) {
  const currentInput = inputFile || "";
  let outDir = "";

  if (settings.imageOutputDir && settings.imageOutputDir.trim()) {
    outDir = settings.imageOutputDir.trim();
  } else if (settings.customOutputDir && settings.customOutputDir.trim()) {
    outDir = settings.customOutputDir.trim();
  }

  // 1. Check custom Image AI output directory (legacy DOM)
  if (!outDir && !options) {
    const imageOutDirInput = document.getElementById("image-ai-output-dir")?.value?.trim();
    if (imageOutDirInput) {
      outDir = imageOutDirInput;
    } else {
      const savedImageDir = getLastImageAiOutDir();
      if (savedImageDir) {
        outDir = savedImageDir;
      }
    }
  }

  // 2. Default directly to the enclosing directory of the source file
  if (!outDir && currentInput) {
    const lastSlash = Math.max(currentInput.lastIndexOf("\\"), currentInput.lastIndexOf("/"));
    if (lastSlash > 0) {
      outDir = currentInput.substring(0, lastSlash);
    }
  }

  // 3. Fallback to settings outputDir or system Pictures directory
  if (!outDir) {
    outDir = settings.outputDir || "C:\\Users\\User\\Pictures";
  }

  const isWindows = outDir.includes("\\") || /^[a-zA-Z]:/.test(outDir);
  const sep = isWindows ? "\\" : "/";
  return `${outDir.replace(/[/\\]+$/, "")}${sep}${defaultFileName}`;
}

export function buildBgRemoverCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const src = inputFile || "C:\\Users\\User\\Pictures\\photo.png";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";
  const model = readSelectOpt(options, "bg-model", "u2net");
  const outputMode = readSelectOpt(options, "bg-output-mode", "transparent");
  const bgColor = readSelectOpt(options, "bg-color", "#ffffff");
  const blurRadius = readOpt(options, "bg-blur-radius", "25") || "25";
  const shouldReplace = readBoolOpt(options, "ai-replace-source", false);
  const device = settings.hwAccel || "auto";

  const defaultOut = `${baseName}_nobg.png`;
  let dst;
  if (shouldReplace) {
    if (outputMode === "transparent" && /\.jpe?g$/i.test(src)) {
      dst = src.replace(/\.[^/.]+$/, ".png");
    } else {
      dst = src;
    }
  } else {
    dst = resolveImageAiDestinationPath(defaultOut, settings, src, options);
  }

  const fakeTileSize = parseInt(readOpt(options, "fake-grid-tile-size", "0") || "0", 10) || 0;
  const fakeGridTolerance = parseFloat(readOpt(options, "fake-grid-tolerance", "14") || "14") || 14;
  const fakeGapThreshold = parseFloat(readOpt(options, "fake-gap-threshold", "15") || "15") || 15;

  const params = {
    input_path: src,
    output_path: dst,
    model,
    output_mode: outputMode,
    bg_color: bgColor,
    blur_radius: parseInt(blurRadius, 10),
    replace_source: shouldReplace,
    device,
    fake_tile_size: fakeTileSize,
    fake_grid_tolerance: fakeGridTolerance,
    fake_gap_threshold: fakeGapThreshold,
  };

  return {
    executable: "image_ai",
    task: "bg_remover",
    params,
    destination: dst,
    fullString: `python src/py/image_ai_engine.py --task bg_remover --params "${JSON.stringify(params).replace(/"/g, '\\"')}"`,
  };
}

export function buildAiUpscalerCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const src = inputFile || "C:\\Users\\User\\Pictures\\photo.png";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";
  const scale = parseInt(readSelectOpt(options, "upscale-factor", "2"), 10) || 2;
  const rawModel = readSelectOpt(options, "upscale-model", "realesrgan-x4plus");
  const model = rawModel === "realesrgan" ? "realesrgan-x4plus" : rawModel;
  const denoise = parseFloat(readOpt(options, "upscale-denoise", "0") || "0") || 0;
  const shouldReplace = readBoolOpt(options, "ai-replace-source", false);
  const device = settings.hwAccel || "auto";

  const ext = (src.split(".").pop() || "png").toLowerCase();
  const defaultOut = `${baseName}_${scale}x_upscaled.${ext === "jpg" ? "png" : ext}`;
  const dst = shouldReplace ? src : resolveImageAiDestinationPath(defaultOut, settings, src, options);
  const params = {
    input_path: src,
    output_path: dst,
    scale,
    model,
    denoise,
    replace_source: shouldReplace,
    device,
  };

  return {
    executable: "image_ai",
    task: "ai_upscaler",
    params,
    destination: dst,
    fullString: `python src/py/image_ai_engine.py --task ai_upscaler --params "${JSON.stringify(params).replace(/"/g, '\\"')}"`,
  };
}

export function buildVectorizerCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const src = inputFile || "C:\\Users\\User\\Pictures\\graphic.png";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";
  const mode = readSelectOpt(options, "vec-mode", "color");
  const numColors = parseInt(readOpt(options, "vec-colors", "8") || "8", 10) || 8;
  const tolerance = parseFloat(readOpt(options, "vec-tolerance", "1.0") || "1.0") || 1.0;
  const monochromeColor = readSelectOpt(options, "vec-mono-color", "#000000");
  const shouldReplace = readBoolOpt(options, "ai-replace-source", false);
  const device = settings.hwAccel || "auto";

  const defaultOut = `${baseName}_vector.svg`;
  const dst = shouldReplace && src.toLowerCase().endsWith(".svg") ? src : resolveImageAiDestinationPath(defaultOut, settings, src, options);
  const params = {
    input_path: src,
    output_path: dst,
    mode,
    num_colors: numColors,
    tolerance,
    monochrome_color: monochromeColor,
    replace_source: shouldReplace,
    device,
  };

  return {
    executable: "image_ai",
    task: "vectorizer",
    params,
    destination: dst,
    fullString: `python src/py/image_ai_engine.py --task vectorizer --params "${JSON.stringify(params).replace(/"/g, '\\"')}"`,
  };
}

export function buildRestoreDenoiseCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const src = inputFile || "C:\\Users\\User\\Pictures\\photo.png";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";
  const method = readSelectOpt(options, "rest-method", "nlmeans");
  const strength = parseFloat(readOpt(options, "rest-strength", "10") || "10") || 10;
  const shouldReplace = readBoolOpt(options, "ai-replace-source", false);
  const device = settings.hwAccel || "auto";

  const ext = (src.split(".").pop() || "png").toLowerCase();
  const defaultOut = `${baseName}_restored.${ext}`;
  const dst = shouldReplace ? src : resolveImageAiDestinationPath(defaultOut, settings, src, options);
  const params = {
    input_path: src,
    output_path: dst,
    method,
    strength,
    replace_source: shouldReplace,
    device,
  };

  return {
    executable: "image_ai",
    task: "restore_denoise",
    params,
    destination: dst,
    fullString: `python src/py/image_ai_engine.py --task restore_denoise --params "${JSON.stringify(params).replace(/"/g, '\\"')}"`,
  };
}

export function buildIconGeneratorCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const src = inputFile || "C:\\Users\\User\\Pictures\\logo.png";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "app_icons";
  const fitMode = readSelectOpt(options, "icon-fit-mode", "contain");
  const bgColor = readSelectOpt(options, "icon-bg-color", "transparent");
  const device = settings.hwAccel || "auto";

  let outDir = "";
  const explicitOut = settings.imageOutputDir?.trim() || settings.customOutputDir?.trim() || "";
  if (explicitOut) {
    const isWindows = explicitOut.includes("\\") || /^[a-zA-Z]:/.test(explicitOut);
    const sep = isWindows ? "\\" : "/";
    outDir = `${explicitOut.replace(/[/\\]+$/, "")}${sep}${baseName}_icons`;
  } else {
    const customOut = !options ? (document.getElementById("image-ai-output-dir")?.value?.trim() || "") : "";
    outDir = customOut || `${settings.outputDir || "C:\\Users\\User\\Pictures"}\\${baseName}_icons`;
  }

  const params = {
    input_path: src,
    output_dir: outDir,
    fit_mode: fitMode,
    bg_color: bgColor,
    device,
  };

  return {
    executable: "image_ai",
    task: "icon_generator",
    params,
    destination: outDir,
    fullString: `python src/py/image_ai_engine.py --task icon_generator --params "${JSON.stringify(params).replace(/"/g, '\\"')}"`,
  };
}

export function buildMetadataCleanerCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const src = inputFile || "C:\\Users\\User\\Pictures\\photo.jpg";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";
  const action = readSelectOpt(options, "meta-action", "strip_all");
  const shouldReplace = readBoolOpt(options, "ai-replace-source", false);
  const device = settings.hwAccel || "auto";

  const ext = (src.split(".").pop() || "jpg").toLowerCase();
  const defaultOut = `${baseName}_clean.${ext}`;
  const dst = shouldReplace ? src : resolveImageAiDestinationPath(defaultOut, settings, src, options);
  const params = {
    input_path: src,
    output_path: dst,
    action,
    replace_source: shouldReplace,
    device,
  };

  return {
    executable: "image_ai",
    task: "metadata_cleaner",
    params,
    destination: dst,
    fullString: `python src/py/image_ai_engine.py --task metadata_cleaner --params "${JSON.stringify(params).replace(/"/g, '\\"')}"`,
  };
}
