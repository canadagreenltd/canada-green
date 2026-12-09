/**
 * Temporary site shutdown.
 * Set to `false` to restore the full site with no other changes.
 */
export const MAINTENANCE_MODE = false;

export const MAINTENANCE_MESSAGE =
  "The website is under maintenance. Kindly visit later";

export const MAINTENANCE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>Canada Green</title>
  <style>
    html, body {
      margin: 0;
      height: 100%;
      background: #ffffff;
      color: #111111;
    }
    body {
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: Arial, Helvetica, sans-serif;
    }
    p {
      margin: 0;
      max-width: 36rem;
      padding: 1.5rem;
      font-size: 1.25rem;
      line-height: 1.5;
      text-align: center;
    }
  </style>
</head>
<body>
  <p>${MAINTENANCE_MESSAGE}</p>
</body>
</html>`;
