
(function () {
  "use strict";

  const viewer = document.getElementById("viewer");
  const infoPanel = document.getElementById("info-panel");
  const infoTitle = document.getElementById("info-title");
  const infoText = document.getElementById("info-text");
  const infoClose = document.getElementById("info-close");
  const langToggle = document.getElementById("lang-toggle");
  const quizToggle = document.getElementById("quiz-toggle");
  const quizBanner = document.getElementById("quiz-banner");
  const quizTargetEl = document.getElementById("quiz-target");
  const quizScoreEl = document.getElementById("quiz-score");

  let lang = "en";
  let quizMode = false;
  let hotspots = [];
  let quizTarget = null;
  let quizScore = { correct: 0, attempts: 0 };
  let hotspotsLoaded = false;
  let answeredCurrentQuestion = false;

  function t(hotspot, field) {
    return hotspot[`${field}_${lang}`] ||
      hotspot[`${field}_en`] || "";
  }

  function showInfo(title, message) {
    infoTitle.textContent = title;
    infoText.textContent = message;
    infoPanel.hidden = false;
  }

  function hideInfo() {
    infoPanel.hidden = true;
  }

  function updateScore() {
    quizScoreEl.textContent =
      `${quizScore.correct}/${quizScore.attempts}`;
  }

  function updateTargetText() {
    if (quizTarget) {
      quizTargetEl.textContent = t(quizTarget, "name");
    }
  }

  // Pilih target hanya saat memulai pertanyaan baru.
  function selectNextQuestion() {
    if (!hotspots.length) return;

    const available = hotspots.filter(
      item => item.id !== quizTarget?.id
    );

    if (!available.length) {
      quizTarget = hotspots[0];
    } else {
      const index = Math.floor(Math.random() * available.length);
      quizTarget = available[index];
    }

    answeredCurrentQuestion = false;
    updateTargetText();

    const nextButton = document.getElementById("next-question");
    if (nextButton) nextButton.disabled = true;
  }

  function handleHotspotClick(hotspot) {
    if (!quizMode) {
      showInfo(
        t(hotspot, "name"),
        t(hotspot, "text")
      );
      return;
    }

    if (!quizTarget || answeredCurrentQuestion) return;

    quizScore.attempts++;

    if (hotspot.id === quizTarget.id) {
      quizScore.correct++;
      answeredCurrentQuestion = true;

      showInfo(
        "Correct! / Benar!",
        `${t(hotspot, "name")} -- ${t(hotspot, "text")}`
      );

      const nextButton = document.getElementById("next-question");
      if (nextButton) nextButton.disabled = false;

    } else {
      showInfo(
        "Not quite / Belum tepat",
        lang === "en"
          ? `You selected ${t(hotspot, "name")}. Try again.`
          : `Kamu memilih ${t(hotspot, "name")}. Silakan coba lagi.`
      );
    }

    updateScore();
  }

  function buildHotspotButton(hotspot) {
    const button = document.createElement("button");

    button.slot = `hotspot-${hotspot.id}`;
    button.className = "hotspot";
    button.dataset.position = hotspot.position.join(" ");
    button.dataset.normal = hotspot.normal.join(" ");
    button.dataset.visibilityAttribute = "visible";
    button.textContent = "+";

    button.setAttribute("aria-label", t(hotspot, "name"));
    button.title = t(hotspot, "name");

    button.addEventListener("click", event => {
      event.stopPropagation();
      handleHotspotClick(hotspot);
    });

    return button;
  }

  function addHotspots() {
    if (hotspotsLoaded || !viewer.loaded || !hotspots.length) {
      return;
    }

    hotspotsLoaded = true;

    hotspots.forEach(hotspot => {
      viewer.appendChild(buildHotspotButton(hotspot));
    });

    // Target pertama dibuat satu kali.
    selectNextQuestion();
    updateScore();

    console.log("Hotspots loaded:", hotspots.length);
  }

  function loadHotspots() {
    fetch("assets/hotspots.json")
      .then(response => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json();
      })
      .then(data => {
        if (!Array.isArray(data.hotspots) || !data.hotspots.length) {
          throw new Error("Data hotspot kosong atau tidak valid.");
        }

        const ids = data.hotspots.map(item => item.id);

        if (
          ids.some(id => !id) ||
          new Set(ids).size !== ids.length
        ) {
          throw new Error("ID hotspot kosong atau duplikat.");
        }

        for (const item of data.hotspots) {
          if (
            !Array.isArray(item.position) ||
            item.position.length !== 3 ||
            !Array.isArray(item.normal) ||
            item.normal.length !== 3
          ) {
            throw new Error(`Koordinat hotspot tidak valid: ${item.id}`);
          }
        }

        hotspots = data.hotspots;
        addHotspots();
      })
      .catch(error => {
        console.error("Hotspot error:", error);
        showInfo("Error", "Hotspot gagal dimuat. Periksa Console.");
      });
  }

  // Tunggu model selesai dimuat.
  viewer.addEventListener("load", addHotspots);

  langToggle.addEventListener("click", () => {
    lang = lang === "en" ? "id" : "en";

    langToggle.textContent =
      lang === "en" ? "EN / ID" : "ID / EN";

    viewer.querySelectorAll(".hotspot").forEach(button => {
      const item = hotspots.find(
        h => button.slot === `hotspot-${h.id}`
      );

      if (item) {
        button.setAttribute("aria-label", t(item, "name"));
        button.title = t(item, "name");
      }
    });

    updateTargetText();
  });

  quizToggle.addEventListener("click", () => {
    quizMode = !quizMode;

    quizToggle.textContent =
      quizMode ? "Quiz mode: on" : "Quiz mode: off";

    quizToggle.setAttribute(
      "aria-pressed",
      String(quizMode)
    );

    quizBanner.hidden = !quizMode;
    hideInfo();

    if (quizMode) {
      updateTargetText();
      updateScore();
    }
  });

  infoClose.addEventListener("click", hideInfo);

  // Tambahkan tombol pertanyaan berikutnya.
  const nextButton = document.createElement("button");
  nextButton.id = "next-question";
  nextButton.type = "button";
  nextButton.textContent = "Pertanyaan Berikutnya";
  nextButton.disabled = true;
  nextButton.className = "pill-button";

  nextButton.style.display = "block";
  nextButton.style.margin = "10px auto";
  nextButton.style.background = "#003366";
  nextButton.style.color = "white";

  nextButton.addEventListener("click", () => {
    if (!quizMode || !answeredCurrentQuestion) return;

    hideInfo();
    selectNextQuestion();
  });

  quizBanner.insertAdjacentElement("afterend", nextButton);

  loadHotspots();

})();
