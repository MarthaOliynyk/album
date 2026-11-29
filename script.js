class ApiClient {
  async request(url, options = {}) {
    const response = await fetch(url, options);
    if (!response.ok) {
      let message = `Помилка запиту (${response.status})`;
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        const body = await response.json();
        message = body.error || message;
      }
      throw new Error(message);
    }
    return response.status === 204 ? null : response.json();
  }

  login(password) {
    return this.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password })
    });
  }

  logout() {
    return this.request("/api/auth/logout", { method: "POST" });
  }

  getAlbums() {
    return this.request("/api/albums");
  }

  createAlbum(name) {
    return this.request("/api/albums", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name })
    });
  }

  renameAlbum(id, name) {
    return this.request(`/api/albums?id=${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name })
    });
  }

  deleteAlbum(id) {
    return this.request(`/api/albums?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  getPhotos(albumId) {
    return this.request(`/api/photos?albumId=${encodeURIComponent(albumId)}`);
  }

  addPhoto(albumId, file) {
    const form = new FormData();
    form.append("photo", file);
    return this.request(`/api/photos?albumId=${encodeURIComponent(albumId)}`, {
      method: "POST",
      body: form
    });
  }

  replacePhoto(albumId, photoId, file) {
    const form = new FormData();
    form.append("photo", file);
    return this.request(
      `/api/photos?albumId=${encodeURIComponent(albumId)}&id=${encodeURIComponent(photoId)}`,
      { method: "PUT", body: form }
    );
  }

  deletePhoto(albumId, photoId) {
    return this.request(
      `/api/photos?albumId=${encodeURIComponent(albumId)}&id=${encodeURIComponent(photoId)}`,
      { method: "DELETE" }
    );
  }
}

class PhotoEditor {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.originalFile = null;
  }

  async open(file) {
    this.originalFile = file;
    const bitmap = await createImageBitmap(file);
    this.canvas.width = bitmap.width;
    this.canvas.height = bitmap.height;
    this.context.drawImage(bitmap, 0, 0);
    bitmap.close();
  }

  rotate() {
    const oldCanvas = document.createElement("canvas");
    oldCanvas.width = this.canvas.width;
    oldCanvas.height = this.canvas.height;
    oldCanvas.getContext("2d").drawImage(this.canvas, 0, 0);

    this.canvas.width = oldCanvas.height;
    this.canvas.height = oldCanvas.width;
    this.context.save();
    this.context.translate(this.canvas.width / 2, this.canvas.height / 2);
    this.context.rotate(Math.PI / 2);
    this.context.drawImage(oldCanvas, -oldCanvas.width / 2, -oldCanvas.height / 2);
    this.context.restore();
  }

  async toFile(name = "edited-photo.jpg") {
    const blob = await new Promise((resolve) =>
      this.canvas.toBlob(resolve, "image/jpeg", 0.92)
    );
    return new File([blob], name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  }
}

class AlbumApp {
  constructor(api) {
    this.api = api;
    this.editor = new PhotoEditor(document.querySelector("#editor"));
    this.currentAlbum = null;
    this.editingPhoto = null;
  }

  bind() {
    document.querySelector("#login-form").addEventListener("submit", (event) => this.login(event));
    document.querySelector("#logout-button").addEventListener("click", () => this.logout());
    document.querySelector("#album-form").addEventListener("submit", (event) => this.createAlbum(event));
    document.querySelector("#back-button").addEventListener("click", () => this.showAlbumList());
    document.querySelector("#rename-album-button").addEventListener("click", () => this.renameAlbum());
    document.querySelector("#delete-album-button").addEventListener("click", () => this.deleteAlbum());
    document.querySelector("#photo-form").addEventListener("submit", (event) => this.addPhoto(event));
    document.querySelector("#rotate-button").addEventListener("click", () => this.editor.rotate());
    document.querySelector("#save-edit-button").addEventListener("click", () => this.saveEdit());
    document.querySelector("#cancel-edit-button").addEventListener("click", () => this.cancelEdit());
  }

  async login(event) {
    event.preventDefault();
    const error = document.querySelector("#login-error");
    error.textContent = "";
    try {
      await this.api.login(document.querySelector("#password").value);
      document.querySelector("#password").value = "";
      await this.showApp();
    } catch (errorObject) {
      error.textContent = errorObject.message;
    }
  }

  async logout() {
    await this.api.logout();
    document.querySelector("#app-view").hidden = true;
    document.querySelector("#login-view").hidden = false;
  }

  async showApp() {
    document.querySelector("#login-view").hidden = true;
    document.querySelector("#app-view").hidden = false;
    await this.loadAlbums();
  }

  async loadAlbums() {
    try {
      const albums = await this.api.getAlbums();
      this.renderAlbums(albums);
    } catch (error) {
      if (error.message.includes("401") || error.message.includes("увійти")) {
        document.querySelector("#app-view").hidden = true;
        document.querySelector("#login-view").hidden = false;
      }
      throw error;
    }
  }

  renderAlbums(albums) {
    document.querySelector("#album-detail").hidden = true;
    const container = document.querySelector("#albums");
    container.hidden = false;
    container.replaceChildren();

    if (!albums.length) {
      container.innerHTML = "<p>Альбомів ще немає.</p>";
      return;
    }

    for (const album of albums) {
      const card = document.createElement("article");
      card.className = "album-card";
      card.innerHTML = `<h2></h2><p>Відкрити альбом</p>`;
      card.querySelector("h2").textContent = album.name;
      card.addEventListener("click", () => this.openAlbum(album));
      container.append(card);
    }
  }

  async createAlbum(event) {
    event.preventDefault();
    const input = document.querySelector("#album-name");
    try {
      await this.api.createAlbum(input.value);
      input.value = "";
      await this.loadAlbums();
    } catch (error) {
      alert(error.message);
    }
  }

  async openAlbum(album) {
    this.currentAlbum = album;
    document.querySelector("#albums").hidden = true;
    document.querySelector("#album-detail").hidden = false;
    document.querySelector("#detail-name").textContent = album.name;
    await this.loadPhotos();
  }

  showAlbumList() {
    this.currentAlbum = null;
    this.cancelEdit();
    document.querySelector("#album-detail").hidden = true;
    document.querySelector("#albums").hidden = false;
  }

  async renameAlbum() {
    const name = prompt("Нова назва альбома", this.currentAlbum.name);
    if (!name) return;
    try {
      const updated = await this.api.renameAlbum(this.currentAlbum.id, name);
      this.currentAlbum = updated;
      document.querySelector("#detail-name").textContent = updated.name;
      await this.loadAlbums();
      document.querySelector("#app-view").hidden = false;
      document.querySelector("#album-detail").hidden = false;
      document.querySelector("#albums").hidden = true;
    } catch (error) {
      alert(error.message);
    }
  }

  async deleteAlbum() {
    const confirmed = await this.confirm(`Видалити альбом «${this.currentAlbum.name}» і всі його фото?`);
    if (!confirmed) return;
    try {
      await this.api.deleteAlbum(this.currentAlbum.id);
      this.showAlbumList();
      await this.loadAlbums();
    } catch (error) {
      alert(error.message);
    }
  }

  async loadPhotos() {
    try {
      const photos = await this.api.getPhotos(this.currentAlbum.id);
      const container = document.querySelector("#photos");
      container.replaceChildren();
      for (const photo of photos) {
        const card = document.createElement("article");
        card.className = "photo-card";
        const image = document.createElement("img");
        image.src = `/api/photos?albumId=${encodeURIComponent(this.currentAlbum.id)}&id=${encodeURIComponent(photo.id)}`;
        image.alt = photo.name;
        card.append(image);

        const actions = document.createElement("div");
        actions.className = "photo-actions";
        const editButton = document.createElement("button");
        editButton.className = "secondary";
        editButton.textContent = "Редагувати";
        editButton.addEventListener("click", () => this.editPhoto(photo));
        const deleteButton = document.createElement("button");
        deleteButton.className = "danger";
        deleteButton.textContent = "Видалити";
        deleteButton.addEventListener("click", () => this.deletePhoto(photo));
        actions.append(editButton, deleteButton);
        card.append(actions);
        container.append(card);
      }
    } catch (error) {
      alert(error.message);
    }
  }

  async addPhoto(event) {
    event.preventDefault();
    const file = document.querySelector("#photo-file").files[0];
    if (!file) return;
    try {
      await this.api.addPhoto(this.currentAlbum.id, file);
      event.target.reset();
      await this.loadPhotos();
    } catch (error) {
      alert(error.message);
    }
  }

  async editPhoto(photo) {
    try {
      const response = await fetch(
        `/api/photos?albumId=${encodeURIComponent(this.currentAlbum.id)}&id=${encodeURIComponent(photo.id)}`
      );
      if (!response.ok) throw new Error("Не вдалося завантажити фото");
      const blob = await response.blob();
      const file = new File([blob], photo.name, { type: blob.type });
      await this.editor.open(file);
      this.editingPhoto = photo;
      document.querySelector("#editor").hidden = false;
      document.querySelector("#editor-controls").hidden = false;
    } catch (error) {
      alert(error.message);
    }
  }

  cancelEdit() {
    this.editingPhoto = null;
    document.querySelector("#editor").hidden = true;
    document.querySelector("#editor-controls").hidden = true;
  }

  async saveEdit() {
    if (!this.editingPhoto) return;
    try {
      const file = await this.editor.toFile(this.editingPhoto.name);
      await this.api.replacePhoto(this.currentAlbum.id, this.editingPhoto.id, file);
      this.cancelEdit();
      await this.loadPhotos();
    } catch (error) {
      alert(error.message);
    }
  }

  async deletePhoto(photo) {
    const confirmed = await this.confirm(`Видалити фото «${photo.name}»?`);
    if (!confirmed) return;
    try {
      await this.api.deletePhoto(this.currentAlbum.id, photo.id);
      await this.loadPhotos();
    } catch (error) {
      alert(error.message);
    }
  }

  confirm(message) {
    const dialog = document.querySelector("#confirm-dialog");
    document.querySelector("#confirm-message").textContent = message;
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    });
  }
}

const app = new AlbumApp(new ApiClient());
app.bind();
app.loadAlbums().catch(() => {});
