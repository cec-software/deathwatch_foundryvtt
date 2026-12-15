(async () => {
  const token = canvas.tokens.controlled[0];
  if (!token) {
    ui.notifications.error("You must select a token first");
    return;
  }

  const target = game.user.targets.first();
  if (!target) {
    ui.notifications.error("You must target a token first");
    return;
  }

  let { range } = scope;
  if (range === undefined) {
    range = await foundry.applications.api.DialogV2.prompt({
      window: { title: "Flamer Template" },
      content: `
        <div class="form-group">
          <label for="flamer-template-range">Range (m)</label>
          <input id="flamer-template-range" name="range" type="number" value="20" min="0" step="any" required>
        </div>`,
      modal: true,
      rejectClose: false,
      ok: {
        label: "Place Template",
        callback: (event, button) => button.form.elements.range.valueAsNumber
      }
    });
    if (range === null) return;
  }

  const rangeMeters = typeof range === "string" ? Number(range) : range;
  if (!Number.isFinite(rangeMeters) || rangeMeters <= 0) {
    ui.notifications.error("Flamer range must be a positive number in meters");
    return;
  }

  const dx = target.center.x - token.center.x;
  const dy = target.center.y - token.center.y;
  const angleRadians = Math.atan2(dy, dx);
  const angleDegrees = angleRadians * (180 / Math.PI);

  const regionData = {
    name: "Flamer Template",
    shapes: [{
      type: "cone",
      x: token.center.x,
      y: token.center.y,
      radius: (rangeMeters / (canvas.grid.distance || 3)) * (canvas.grid.size || 100),
      angle: 30,
      rotation: angleDegrees
    }],
    color: "#FF4400",
    elevation: { bottom: 0, top: 5 },
    visibility: 2,
    locked: false,
    ownership: {
      default: 0,
      [game.user.id]: 3
    },
    flags: {
      deathwatch: {
        isAttackTemplate: true,
        createdByTurn: game.combat?.current?.turn,
        createdInRound: game.combat?.current?.round,
        weaponType: "flamer"
      }
    }
  };

  await canvas.scene.createEmbeddedDocuments("Region", [regionData]);
  canvas.regions.activate();
  ui.notifications.info("Flamer template placed - adjust as needed");
})();
