# BLocate frontend

The landing page and guardian dashboard, built with Next.js, TypeScript and Tailwind CSS. Guardians sign in with MetaMask, and patient records are read directly from the contract with ethers.js.

Vitals, distance, map position and history are placeholder data. The dashboard does not read from GunDB or receive live alerts yet.

## Run it

You need Node.js 20.9 or newer and a browser with MetaMask set to the Sepolia test network.

```bash
npm install
npm run dev
```

Then open <http://localhost:3000>. Run `npm run lint` and `npm run build` before opening a pull request.

## AI recommendation

The patient page asks a local [Ollama](https://ollama.com) model for a recommendation. The page works without it and shows an error in that section. To enable it:

```bash
ollama pull llama3.2:3b
ollama serve
```

The recommendation is based on the placeholder vitals, so it says nothing about the real patient.

## Contract address

The address is hardcoded in six files, and they do not all match:

| Files | Address |
| --- | --- |
| `app/login/page.tsx`, `app/setup/page.tsx` | `0xF9C608cD2E5Ae512C93C2597aC86764c99C9021C` |
| `app/add-patient/page.tsx`, `app/patient/page.tsx`, `app/patient/[id]/page.tsx`, `components/Sidebar.tsx` | `0x717CD91f1C0897CEc98e3e1F85d3Cd6FE7D73C4B` |

After deploying your own contract, change all six.

## Routes

| Route | Page |
| --- | --- |
| `/` | Landing page |
| `/login` | Connect MetaMask |
| `/setup` | Set the guardian's display name |
| `/patient` | Patients of the connected guardian |
| `/patient/[id]` | Patient profile from the contract, with placeholder vitals |
| `/add-patient` | Register a device and patient |
| `/history`, `/history/[id]` | Placeholder history |
| `/product` | Empty page |
