/* Home page script. Shared navigation and the privacy banner remain in src/js/site-menu.js and src/js/privacy-banner.js. */

(function () {
	var lightbox = document.getElementById("home-lightbox");
	if (!lightbox) {
		return;
	}

	var image = lightbox.querySelector(".home-lightbox-image");
	var closeButton = lightbox.querySelector(".home-lightbox-close");
	var triggers = document.querySelectorAll(".home-shot-trigger");
	var activeTrigger = null;

	function openLightbox(trigger) {
		var shot = trigger.querySelector("img");
		if (!shot) {
			return;
		}

		activeTrigger = trigger;
		image.src = shot.currentSrc || shot.src;
		image.alt = shot.alt;
		lightbox.hidden = false;
		document.body.classList.add("home-lightbox-open");
		closeButton.focus();
	}

	function closeLightbox() {
		if (lightbox.hidden) {
			return;
		}

		lightbox.hidden = true;
		image.removeAttribute("src");
		image.alt = "";
		document.body.classList.remove("home-lightbox-open");

		if (activeTrigger) {
			activeTrigger.focus();
			activeTrigger = null;
		}
	}

	triggers.forEach(function (trigger) {
		trigger.addEventListener("click", function () {
			openLightbox(trigger);
		});
	});

	lightbox.addEventListener("click", function (event) {
		if (event.target !== image) {
			closeLightbox();
		}
	});

	document.addEventListener("keydown", function (event) {
		if (event.key === "Escape") {
			closeLightbox();
		}
	});
})();
