# GigaChad Within File Service

Minimal Node.js file server for the launcher download test.

The launcher API test currently calls:

```text
http://2243104.dauswc.org/tester/download?filename=GigaChad-within.zip
```

This service serves files from:

```text
my-service/package/
```

It serves the website from the repository `site/` folder. On the server, either place the folder here:

```text
~/my-service/site/
```

or run with an explicit site path:

```bash
SITE_DIR=/path/to/site node server.js
```

The `filename` query parameter is the file name to find inside that folder. For example:

```text
~/my-service/package/GigaChad-within.zip
~/my-service/package/GigaChad_Launcher.zip
```

If the requested file does not exist, the service returns `site/download-error.html`.

## Server Folder

On the server:

```bash
cd ~/my-service
mkdir -p package
```

Put the ZIP here:

```text
~/my-service/package/GigaChad-within.zip
~/my-service/package/GigaChad_Launcher.zip
```

## Run

```bash
node server.js
```

Default bind:

```text
0.0.0.0:8080
```

Use a different port:

```bash
PORT=3000 node server.js
```

## Test

Health check:

```bash
curl http://127.0.0.1:8080/
```

The root path serves:

```text
index.html
```

Download test:

```bash
curl -L -o test.zip "http://127.0.0.1:8080/tester/download?filename=GigaChad-within.zip"
```

If the domain is mapped to this service, the launcher can request:

```text
http://2243104.dauswc.org/tester/download?filename=GigaChad-within.zip
```
