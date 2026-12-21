import { modelState } from "../ModelState.js";


export const connectionManager = new class ConnectionManager {
    constructor() {
        this.connections = [];
        this.isConnecting = false;
        this.activeSourceSocket = null;
        this.tempPathEl = null;
        this.selectedConnection = null;

        this.svgLayer = document.getElementById("svgConnectionsLayer");
        this.viewport = document.getElementById("graphViewport");

        this.initGlobalListeners();
    }

    initGlobalListeners() {
        window.addEventListener("mousemove", (e) => {
            if (!this.isConnecting || !this.tempPathEl) return;
            const targetCoords = this.getCanvasRelativeCoords(e.clientX, e.clientY);
            const sourceCoords = this.getSocketCenter(this.activeSourceSocket);

            this.tempPathEl.setAttribute("d", this.getBezierPath(sourceCoords.x, sourceCoords.y, targetCoords.x, targetCoords.y));
        });

        window.addEventListener("mouseup", () => {
            if (this.isConnecting) {
                this.cancelConnection();
            }
        });

        document.addEventListener("mousedown", (e) => {
            if (e.target.closest("#canvasContainer") && !e.target.closest(".connection, .graph-node, .canvas-toolbar")) this.clearSelection()
        })

        document.addEventListener("keydown", (e) => {
            if (this.selectedConnection === null || (e.key !== "Delete" && e.key !== "Backspace") || e.target.closest("input, select, textarea"))
                return;
            e.preventDefault(); this.removeConnection(this.selectedConnection);
        })
    }

    attachSocketListeners(nodeElement) {
        const outputSocket = nodeElement.querySelector(".socket-output");
        const inputSocket = nodeElement.querySelector(".socket-input");

        if (outputSocket) {
            outputSocket.addEventListener("mousedown", (e) => {
                e.stopPropagation();
                this.startConnection(outputSocket);
            });
        }

        if (inputSocket) {
            inputSocket.addEventListener("mouseup", (e) => {
                e.stopPropagation();
                if (this.isConnecting) {
                    this.completeConnection(inputSocket);
                }
            });
        }
    }

    startConnection(socket) {
        this.isConnecting = true;
        this.activeSourceSocket = socket;

        this.tempPathEl = document.createElementNS("http://www.w3.org/2000/svg", "path");
        this.tempPathEl.setAttribute("class", "connection-path temp-wire");
        this.svgLayer.appendChild(this.tempPathEl);
    }

    completeConnection(targetSocket) {
        const sourceNode = this.activeSourceSocket.closest(".graph-node");
        const targetNode = targetSocket.closest(".graph-node");

        if (sourceNode === targetNode) {
            this.cancelConnection();
            return;
        }

        const exists = this.connections.some(
            c => c.fromSocket === this.activeSourceSocket && c.toSocket === targetSocket
        );

        if (!exists) {
            const SVG_NS = "http://www.w3.org/2000/svg";

            const groupEl = document.createElementNS(SVG_NS, "g");
            groupEl.setAttribute("class", "connection");

            const pathEl = document.createElementNS(SVG_NS, "path");
            pathEl.setAttribute("class", "connection-path");

            const hitEl = document.createElementNS(SVG_NS, "path");
            hitEl.setAttribute("class", "connection-hit");
            hitEl.setAttribute("tabindex", "0");
            hitEl.setAttribute("role", "button");
            hitEl.setAttribute("aria-label", `Inspect connection from ${sourceNode.id} to ${targetNode.id}`);
            hitEl.addEventListener("keydown", e => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    this.selectConnection(connection);
                }
            });
            hitEl.addEventListener("click", (e) => {e.stopPropagation();
                this.selectConnection(connection)
            });

            groupEl.appendChild(pathEl);
            groupEl.appendChild(hitEl);

            const connection = {
                fromNode: sourceNode,
                toNode: targetNode,
                fromSocket: this.activeSourceSocket,
                toSocket: targetSocket,
                groupEl: groupEl,
                pathEl: pathEl,
                hitEl: hitEl,
            };

            this.svgLayer.appendChild(groupEl);

            this.connections.push(connection);
            this.updateConnectionPath(connection);
        }
        modelState.addEdge(sourceNode.id, targetNode.id);
        this.cancelConnection();
        if (!exists) window.dispatchEvent(new CustomEvent("modelGraphUpdated"));
    }

    cancelConnection() {
        if (this.tempPathEl) {
            this.tempPathEl.remove();
            this.tempPathEl = null;
        }
        this.isConnecting = false;
        this.activeSourceSocket = null;
    }

    updateNodeConnections(nodeElement) {
        this.connections.forEach(conn => {
            if (conn.fromNode === nodeElement || conn.toNode === nodeElement) {
                this.updateConnectionPath(conn);
            }
        });
    }

    updateConnectionPath(conn) {
        const start = this.getSocketCenter(conn.fromSocket);
        const end = this.getSocketCenter(conn.toSocket);
        const d = this.getBezierPath(start.x, start.y, end.x, end.y);
        conn.pathEl.setAttribute("d", d);
        conn.hitEl.setAttribute("d", d);
    }

    clearSelection(){
        if (this.selectedConnection !== null) {
            this.selectedConnection.groupEl.classList.remove("selected");
            this.selectedConnection = null;
        }
    }

    selectConnection(connection) {
        this.clearSelection();
        this.selectedConnection = connection;
        this.selectedConnection.groupEl.classList.add("selected");
        window.dispatchEvent(new CustomEvent("inspectConnection", {
            detail: {fromNodeId: connection.fromNode.id, toNodeId: connection.toNode.id}
        }));
    }

    removeConnection(connection) {
        this.connections = this.connections.filter(c => c !== connection);
        modelState.removeEdge(connection.fromNode.id, connection.toNode.id);
        if (this.selectedConnection === connection) this.clearSelection();
        connection.groupEl.remove();
        window.dispatchEvent(new CustomEvent("modelGraphUpdated"))
    }

    getBezierPath(x1, y1, x2, y2) {
        const dx = Math.abs(x2 - x1) * 0.5;
        return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
    }

    getSocketCenter(socketEl) {
        const viewportRect = this.viewport.getBoundingClientRect();
        const socketRect = socketEl.getBoundingClientRect();
        return {
            x: socketRect.left - viewportRect.left + socketRect.width / 2,
            y: socketRect.top - viewportRect.top + socketRect.height / 2
        };
    }

    getCanvasRelativeCoords(clientX, clientY) {
        const viewportRect = this.viewport.getBoundingClientRect();
        return {
            x: clientX - viewportRect.left,
            y: clientY - viewportRect.top
        };
    }

    removeNodeConnections(nodeElement) {
        this.connections = this.connections.filter(conn => {
            if (conn.fromNode === nodeElement || conn.toNode === nodeElement) {
                if (this.selectedConnection === conn) this.clearSelection();
                conn.groupEl.remove();
                return false;
            }
            return true;
        });
    }

    clearAll() {
        this.clearSelection();
        this.connections.forEach(conn => conn.groupEl.remove());
        this.connections = [];
        this.cancelConnection();
    }
}
