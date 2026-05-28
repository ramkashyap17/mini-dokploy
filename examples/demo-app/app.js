const express = require("express");

const app = express();
const PORT = process.env.PORT || 3000;

app.get("/", (_req, res) => {
  res.send("Hello from Mini-Dokploy demo app");
});

app.listen(PORT, () => {
  console.log(`Demo app listening on ${PORT}`);
});
