require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { createUserAgentGuard } = require("./middleware/userAgentGuard");

const registerRoute = require("./routes/register");
const submitRoute = require("./routes/submit");
const dataRoute = require("./routes/data");
const sessionRoute = require("./routes/session");

const app = express();
const userAgentGuard = createUserAgentGuard();

const configuredFrontendOrigin = process.env.FRONTEND_URL;

const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser requests (no Origin header), e.g. health checks.
    if (!origin) {
      callback(null, true);
      return;
    }

    if (configuredFrontendOrigin && origin === configuredFrontendOrigin) {
      callback(null, true);
      return;
    }

    callback(new Error("Not allowed by CORS"));
  },
};

app.use(cors(corsOptions));
app.use(express.json({ limit: "5mb" }));

app.use("/register", userAgentGuard);
app.use("/submit", userAgentGuard);
app.use("/session", userAgentGuard);

app.use("/register", registerRoute);
app.use("/submit", submitRoute);
app.use("/data", dataRoute);
app.use("/session", sessionRoute);

app.get("/health", (_req, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));
