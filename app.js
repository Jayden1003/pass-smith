(() => {
  "use strict";

  // DOM references
  const outputField = document.getElementById("output");
  const toggleVisibilityButton = document.getElementById("toggle-visibility");
  const copyButton = document.getElementById("copy");
  const strengthMeter = document.getElementById("strength-meter");
  const strengthFill = document.getElementById("strength-fill");
  const strengthText = document.getElementById("strength-text");
  const lengthRange = document.getElementById("length");
  const lengthNumber = document.getElementById("length-number");
  const includeLowercaseCheckbox = document.getElementById("lowercase");
  const includeUppercaseCheckbox = document.getElementById("uppercase");
  const includeNumbersCheckbox = document.getElementById("numbers");
  const includeSymbolsCheckbox = document.getElementById("symbols");
  const customSymbolsInput = document.getElementById("custom-symbols");
  const excludeSimilarCheckbox = document.getElementById("exclude-similar");
  const excludeAmbiguousCheckbox = document.getElementById("exclude-ambiguous");
  const generateButton = document.getElementById("generate");
  const regenerateButton = document.getElementById("regenerate");

  const DEFAULT_SETTINGS = {
    length: 16,
    includeLowercase: true,
    includeUppercase: true,
    includeNumbers: true,
    includeSymbols: false,
    customSymbols: "",
    excludeSimilar: false,
    excludeAmbiguous: false,
  };

  const LOCAL_STORAGE_KEY = "pass-smith-settings";

  // Character sets
  const LOWERCASE = "abcdefghijklmnopqrstuvwxyz";
  const UPPERCASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const NUMBERS = "0123456789";
  const SYMBOLS = "~!@#$%^&*_+-=|:;,.?"; // Excludes quotes and brackets by default

  // Sets that may be excluded
  const SIMILAR = new Set(["i", "I", "l", "1", "O", "0"]);
  const AMBIGUOUS = new Set(["{", "}", "[", "]", "(", ")", "/", "\\", "'", '"', "`", "~", ",", ";", ":", ".", "<", ">"]);

  // Utilities
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function getCryptoRandomInt(maxExclusive) {
    // Secure random integer in [0, maxExclusive)
    if (!(Number.isInteger(maxExclusive) && maxExclusive > 0)) {
      throw new Error("maxExclusive 必须为正整数");
    }
    const range = maxExclusive;
    // Find the largest multiple of range less than 2^32 to avoid modulo bias
    const maxUnbiased = Math.floor(0xffffffff / range) * range;
    const buffer = new Uint32Array(1);
    while (true) {
      crypto.getRandomValues(buffer);
      if (buffer[0] < maxUnbiased) {
        return buffer[0] % range;
      }
    }
  }

  function shuffleInPlace(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = getCryptoRandomInt(i + 1);
      const t = array[i];
      array[i] = array[j];
      array[j] = t;
    }
  }

  function filterOutChars(characters, setsToExclude) {
    if (!setsToExclude || setsToExclude.length === 0) return characters;
    const excluded = new Set();
    for (const set of setsToExclude) {
      for (const ch of set) excluded.add(ch);
    }
    let result = "";
    for (const ch of characters) {
      if (!excluded.has(ch)) result += ch;
    }
    return result;
  }

  function buildCharacterPool(settings) {
    const { includeLowercase, includeUppercase, includeNumbers, includeSymbols, customSymbols, excludeSimilar, excludeAmbiguous } = settings;

    const sets = [];
    if (includeLowercase) sets.push(LOWERCASE);
    if (includeUppercase) sets.push(UPPERCASE);
    if (includeNumbers) sets.push(NUMBERS);

    let symbolSet = "";
    if (includeSymbols) symbolSet += SYMBOLS;
    if (customSymbols && customSymbols.length > 0) symbolSet += customSymbols;
    if (symbolSet.length > 0) sets.push(symbolSet);

    // Apply filters
    const excludeSets = [];
    if (excludeSimilar) excludeSets.push(SIMILAR);
    if (excludeAmbiguous) excludeSets.push(AMBIGUOUS);

    const finalSets = sets
      .map((s) => filterOutChars(s, excludeSets))
      .filter((s) => s.length > 0);

    return finalSets;
  }

  function generatePassword(settings) {
    const { length } = settings;
    const sets = buildCharacterPool(settings);
    if (sets.length === 0) {
      throw new Error("至少选择一个字符集");
    }

    const pool = Array.from(new Set(sets.join(""))).join("");
    if (pool.length === 0) {
      throw new Error("过滤后字符集为空，请调整设置");
    }

    const result = [];

    // Ensure at least one char from each selected set
    for (const set of sets) {
      const index = getCryptoRandomInt(set.length);
      result.push(set[index]);
    }

    // Fill the rest
    for (let i = result.length; i < length; i++) {
      const index = getCryptoRandomInt(pool.length);
      result.push(pool[index]);
    }

    shuffleInPlace(result);
    return result.join("");
  }

  function estimateEntropyBits(length, poolSize) {
    if (length <= 0 || poolSize <= 1) return 0;
    // H = L * log2(poolSize)
    return length * Math.log2(poolSize);
  }

  function describeStrength(entropyBits) {
    // Simple mapping for human-readable feedback
    if (entropyBits < 28) return { label: "很弱", color: "#ef4444" };
    if (entropyBits < 35) return { label: "弱", color: "#f59e0b" };
    if (entropyBits < 60) return { label: "中", color: "#10b981" };
    if (entropyBits < 80) return { label: "强", color: "#22c55e" };
    return { label: "很强", color: "#16a34a" };
  }

  function updateStrength(password, settings) {
    const sets = buildCharacterPool(settings);
    const poolSize = new Set(sets.join("")) .size;
    const entropy = estimateEntropyBits(password.length, poolSize);
    const info = describeStrength(entropy);
    const percent = Math.max(0, Math.min(100, Math.round((entropy / 80) * 100)));

    strengthMeter.value = percent;
    strengthMeter.style.setProperty("accent-color", info.color);
    strengthText.textContent = `${info.label} · 估算熵值 ${entropy.toFixed(1)} bits`;
    if (strengthFill) {
      strengthFill.style.width = `${percent}%`;
    }
  }

  function setOutput(text) {
    outputField.value = text;
    updateStrength(text, readSettingsFromUI());
  }

  function copyToClipboard(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => flashButton(copyButton, "已复制"),
        () => fallbackCopy(text)
      );
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    try {
      const temp = document.createElement("textarea");
      temp.value = text;
      temp.setAttribute("readonly", "");
      temp.style.position = "absolute";
      temp.style.left = "-9999px";
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
      flashButton(copyButton, "已复制");
    } catch (e) {
      alert("复制失败，请手动复制");
    }
  }

  function flashButton(button, text) {
    const original = button.textContent;
    button.textContent = text;
    button.disabled = true;
    setTimeout(() => {
      button.textContent = original;
      button.disabled = false;
    }, 900);
  }

  function readSettingsFromUI() {
    const settings = {
      length: clamp(parseInt(lengthNumber.value || lengthRange.value, 10) || DEFAULT_SETTINGS.length, 4, 128),
      includeLowercase: includeLowercaseCheckbox.checked,
      includeUppercase: includeUppercaseCheckbox.checked,
      includeNumbers: includeNumbersCheckbox.checked,
      includeSymbols: includeSymbolsCheckbox.checked,
      customSymbols: (customSymbolsInput.value || "").replace(/\s/g, ""),
      excludeSimilar: excludeSimilarCheckbox.checked,
      excludeAmbiguous: excludeAmbiguousCheckbox.checked,
    };
    return settings;
  }

  function writeSettingsToUI(settings) {
    lengthRange.value = String(settings.length);
    lengthNumber.value = String(settings.length);
    includeLowercaseCheckbox.checked = !!settings.includeLowercase;
    includeUppercaseCheckbox.checked = !!settings.includeUppercase;
    includeNumbersCheckbox.checked = !!settings.includeNumbers;
    includeSymbolsCheckbox.checked = !!settings.includeSymbols;
    customSymbolsInput.value = settings.customSymbols || "";
    excludeSimilarCheckbox.checked = !!settings.excludeSimilar;
    excludeAmbiguousCheckbox.checked = !!settings.excludeAmbiguous;
  }

  function persistSettings(settings) {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(settings));
    } catch {}
  }

  function restoreSettings() {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function syncLengthInputs(source) {
    if (source === lengthRange) {
      lengthNumber.value = lengthRange.value;
    } else {
      lengthRange.value = String(clamp(parseInt(lengthNumber.value || "", 10) || DEFAULT_SETTINGS.length, 4, 128));
      lengthNumber.value = lengthRange.value;
    }
  }

  function ensureAtLeastOneCharset() {
    const anyChecked = includeLowercaseCheckbox.checked || includeUppercaseCheckbox.checked || includeNumbersCheckbox.checked || includeSymbolsCheckbox.checked || (customSymbolsInput.value && customSymbolsInput.value.length > 0);
    generateButton.disabled = !anyChecked;
    regenerateButton.disabled = !anyChecked;
    copyButton.disabled = outputField.value.length === 0;
  }

  function doGenerate() {
    try {
      const settings = readSettingsFromUI();
      persistSettings(settings);
      const password = generatePassword(settings);
      setOutput(password);
      ensureAtLeastOneCharset();
    } catch (e) {
      alert(e.message || String(e));
    }
  }

  // Event wiring
  function init() {
    // Restore settings
    const restored = restoreSettings();
    writeSettingsToUI(restored);

    // Initial generation
    try {
      const initial = generatePassword(restored);
      setOutput(initial);
    } catch {
      setOutput("");
    }

    // Bind events
    lengthRange.addEventListener("input", () => {
      syncLengthInputs(lengthRange);
    });
    lengthRange.addEventListener("change", () => {
      persistSettings(readSettingsFromUI());
      doGenerate();
    });

    lengthNumber.addEventListener("input", () => {
      syncLengthInputs(lengthNumber);
    });
    lengthNumber.addEventListener("change", () => {
      persistSettings(readSettingsFromUI());
      doGenerate();
    });

    for (const checkbox of [includeLowercaseCheckbox, includeUppercaseCheckbox, includeNumbersCheckbox, includeSymbolsCheckbox, excludeSimilarCheckbox, excludeAmbiguousCheckbox]) {
      checkbox.addEventListener("change", () => {
        persistSettings(readSettingsFromUI());
        doGenerate();
      });
    }

    customSymbolsInput.addEventListener("input", () => {
      persistSettings(readSettingsFromUI());
    });
    customSymbolsInput.addEventListener("change", () => {
      doGenerate();
    });

    generateButton.addEventListener("click", doGenerate);
    regenerateButton.addEventListener("click", doGenerate);

    toggleVisibilityButton.addEventListener("click", () => {
      const showing = outputField.type === "text";
      outputField.type = showing ? "password" : "text";
      const label = toggleVisibilityButton.querySelector(".btn-label");
      if (label) label.textContent = showing ? "显示" : "隐藏";
    });

    copyButton.addEventListener("click", () => {
      copyToClipboard(outputField.value);
    });

    // Keyboard shortcuts
    window.addEventListener("keydown", (e) => {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
      if (e.key === "g" || e.key === "G") {
        e.preventDefault();
        doGenerate();
      } else if (e.key === "c" || e.key === "C") {
        e.preventDefault();
        copyToClipboard(outputField.value);
      }
    });

    ensureAtLeastOneCharset();
  }

  document.addEventListener("DOMContentLoaded", init);
})();


