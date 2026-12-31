# New Year Badminton Tournament 2027

A mobile-friendly registration form with its own response database. Participants do not need a Google account. The form asks for availability and, when Yes is selected, name, age and gender (Male or Female). No responses are saved without player details.

## Try it on your computer

1. Install Node.js 24 or newer if it is not already installed.
2. Extract the ZIP and double-click `Start-Registration.bat`.
3. Open http://localhost:3000 for the form.
4. Open http://localhost:3000/admin to view responses and download a CSV. Sign in as `admin` using the password in `.data/admin-password.txt`.

Keep the server window open while testing. The local address works on your computer only. Responses are saved in `.data/registrations.sqlite`.

## Share on WhatsApp

Deploy this folder to a Node.js host or a container host with a **persistent disk** and HTTPS. Static-only hosting cannot run the server or save responses.

Set these environment variables in the hosting dashboard.

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `PORT` | The port assigned by your host, if required |
| `DATA_DIR` | A directory on the persistent disk, such as `/data` |
| `ADMIN_PASSWORD` | A unique, strong password of at least 12 characters |

Start with `node server.js`. The included Dockerfile can also build a container. Mount a persistent volume at `/data` and set `ADMIN_PASSWORD` as a secret when using the container. Use a single server instance with the SQLite database on its local persistent disk.

Share the host's HTTPS address for `/` with participants. Keep `/admin` and its password private. The admin page supports CSV export. The server requires HTTPS in deployment to protect the administrator's sign-in and participants' details in transit. Configure HTTPS at your host or reverse proxy.

The existing poster's Google Forms link and QR code must be replaced with the new public address after deployment. The local address cannot be used for people outside your computer.

## Data and maintenance

Responses include a UTC timestamp, availability and the details supplied by available players. The database is private to the server. Restrict access to the hosting account, back up the persistent disk securely, and delete responses when the tournament no longer needs them. Avoid committing or uploading the `.data` folder. If using a reverse proxy, configure appropriate request rate limiting there as well.

Run the automated checks with `npm test`. No third-party packages are required.
