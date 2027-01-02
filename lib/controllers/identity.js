import express from "express";
import { getSiteConfig } from "../storage/get-site-config.js";
import { saveSiteConfig } from "../storage/save-site-config.js";
import { writeSiteJson } from "../render/write-site-json.js";
import {
  isValidUrl, isValidEmail, isValidLocale,
  normalizeCategoriesInput,
} from "../validators/identity.js";
import { sanitizeSocialList } from "../validators/social.js";

const TIMEZONE_RE = /^[A-Za-z]+\/[A-Za-z_\/]+$/;

function validLocale(raw) {
  const v = (raw || "").trim();
  return isValidLocale(v) ? v : "en";
}

function validTimezone(raw) {
  const v = (raw || "").trim();
  if (v === "UTC") return v;
  return TIMEZONE_RE.test(v) ? v : "UTC";
}

function safeString(raw) {
  return typeof raw === "string" ? raw.trim() : "";
}

function safeUrlOrEmpty(raw) {
  const v = safeString(raw);
  return isValidUrl(v, { allowEmpty: true }) ? v : "";
}

/** An image: a full address, or a path on this site such as `/media/me.jpg` */
function safeImageOrEmpty(raw) {
  const v = safeString(raw);
  return /^\/(?![/\\])\S+$/.test(v) ? v : safeUrlOrEmpty(v);
}

function safeEmailOrEmpty(raw) {
  const v = safeString(raw);
  return isValidEmail(v, { allowEmpty: true }) ? v : "";
}

function parseSocialFromBody(body) {
  if (!body.social) return [];
  const raw = Array.isArray(body.social) ? body.social : Object.values(body.social);
  return sanitizeSocialList(raw);
}

export function parseIdentityBody(body) {
  return {
    name:           safeString(body.name),
    siteName:       safeString(body.siteName),
    avatar:         safeImageOrEmpty(body.avatar),
    title:          safeString(body.title),
    pronoun:        safeString(body.pronoun),
    bio:            safeString(body.bio),
    description:    safeString(body.description),
    locality:       safeString(body.locality),
    country:        safeString(body.country),
    org:            safeString(body.org),
    url:            safeUrlOrEmpty(body.url),
    email:          safeEmailOrEmpty(body.email),
    keyUrl:         safeUrlOrEmpty(body.keyUrl),
    categories:     normalizeCategoriesInput(body.categories),
    social:         parseSocialFromBody(body),
    locale:         validLocale(body.locale),
    timezone:       validTimezone(body.timezone),
    defaultOgImage: safeImageOrEmpty(body.defaultOgImage),
    tagline:        safeString(body.tagline),
  };
}

/**
 * The logo and the site icon are on this screen, but stored with the branding,
 * where the theme reads them. A form without the fields leaves them alone.
 */
export function parsePicturesBody(body) {
  const pictures = {};
  for (const name of ["logo", "favicon"]) {
    if (Object.hasOwn(body, name)) pictures[name] = safeImageOrEmpty(body[name]);
  }
  return pictures;
}

export function identityRouter(Indiekit) {
  const router = express.Router();

  router.get("/", async (req, res, next) => {
    try {
      const config = await getSiteConfig(Indiekit);
      res.render("site-config-identity", {
        config,
        activeTab: "identity",
        // Flash flag: the admin Nunjucks env doesn't expose `request`, so
        // the redirect query param must be passed through as a local.
        saved: req.query?.saved,
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/", async (req, res, next) => {
    try {
      const identity = parseIdentityBody(req.body ?? {});
      const userIdent = Indiekit.config?.publication?.me || "unknown";
      const updated = await saveSiteConfig(
        Indiekit,
        { identity, branding: parsePicturesBody(req.body ?? {}) },
        userIdent,
      );
      await writeSiteJson(updated);
      res.redirect("/site-config/identity?saved=1");
    } catch (error) {
      next(error);
    }
  });

  return router;
}
