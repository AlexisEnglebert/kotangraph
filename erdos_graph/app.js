(function () {
  const GRAPH_ROOT_NAME = 'Kotangente';
  let graphRootNodeId = null;
  const GraphConstructor = window.graphology && window.graphology.Graph;
  const SigmaRenderer = window.Sigma || (window.sigma ? window.sigma.Sigma : null);
  const container = document.getElementById('sigma-container');
  const addPersonForm = document.getElementById('add-person-form');
  const personInput = document.getElementById('person-name');
  const addFriendshipForm = document.getElementById('add-friendship-form');
  const friendAInput = document.getElementById('friend-a');
  const friendBInput = document.getElementById('friend-b');
  const removePersonForm = document.getElementById('remove-person-form');
  const removePersonInput = document.getElementById('remove-person-name');
  const statusBanner = document.getElementById('status-banner');
  const statusText = document.getElementById('status-text');
  const namesList = document.getElementById('names-list');
  const erdosList = document.getElementById('erdos-list');

  if (!GraphConstructor) {
    container.innerHTML = "<p style='padding:1.5rem'>Impossible de charger Graphology depuis le CDN. Vérifie ta connexion internet.</p>";
    return;
  }

  const graph = new GraphConstructor({ type: 'undirected', multi: false });

  if (!SigmaRenderer) {
    container.innerHTML = "<p style='padding:1.5rem'>Impossible de charger Sigma.js depuis le CDN. Vérifie ta connexion internet.</p>";
    return;
  }

  // Keep a reference for potential future interactions or debugging.
  // eslint-disable-next-line no-unused-vars
  const renderer = new SigmaRenderer(graph, container, {
    allowInvalidContainer: false
  });

  function normalizeName(name) {
    return name.trim().replace(/\s+/g, ' ');
  }

  function randomPosition() {
    const order = Math.max(graph.order || 1, 1);
    const radius = Math.sqrt(order) * 20;
    const angle = Math.random() * Math.PI * 2;
    return {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius
    };
  }

  function showStatus(message, type = 'success') {
    statusBanner.classList.remove('success', 'error', 'show');
    statusBanner.classList.add(type, 'show');
    statusText.textContent = message;
    window.clearTimeout(showStatus.timeout);
    showStatus.timeout = window.setTimeout(() => {
      statusBanner.classList.remove('show');
    }, 4000);
  }

  function updateNameOptions() {
    namesList.innerHTML = '';
    const fragment = document.createDocumentFragment();
    graph.forEachNode((node, attrs) => {
      const option = document.createElement('option');
      option.value = attrs.label;
      fragment.appendChild(option);
    });
    namesList.appendChild(fragment);
  }

  function computeErdosNumbers() {
    if (!graphRootNodeId || !graph.hasNode(graphRootNodeId)) {
      graphRootNodeId = null;
    }
    if (!graphRootNodeId) {
      graph.someNode((node, attrs) => {
        if (normalizeName(attrs.label).toLowerCase() === GRAPH_ROOT_NAME.toLowerCase()) {
          graphRootNodeId = node;
          return true;
        }
        return false;
      });
    }

    const distances = new Map();
    if (graphRootNodeId && graph.hasNode(graphRootNodeId)) {
      const queue = [graphRootNodeId];
      distances.set(graphRootNodeId, 0);
      while (queue.length > 0) {
        const node = queue.shift();
        const depth = distances.get(node);
        graph.forEachNeighbor(node, neighbor => {
          if (!distances.has(neighbor)) {
            distances.set(neighbor, depth + 1);
            queue.push(neighbor);
          }
        });
      }
    }

    const palette = ['#d63031', '#e67e22', '#f1c40f', '#2ecc71', '#3498db', '#9b59b6', '#34495e'];
    graph.forEachNode((node, attrs) => {
      const distance = distances.has(node) ? distances.get(node) : Infinity;
      const cappedDistance = Math.min(distance, palette.length - 1);
      graph.mergeNodeAttributes(node, {
        color: Number.isFinite(distance) ? palette[cappedDistance] : '#bdc3c7',
        size: Number.isFinite(distance) ? 14 - Math.min(distance, 4) : 10
      });
    });

    const nodes = graph
      .nodes()
      .map(node => ({
        id: node,
        label: graph.getNodeAttribute(node, 'label'),
        distance: distances.has(node) ? distances.get(node) : Infinity
      }))
      .sort((a, b) => {
        if (a.distance === b.distance) {
          return a.label.localeCompare(b.label, 'fr');
        }
        return a.distance - b.distance;
      });

    erdosList.innerHTML = '';
    const fragment = document.createDocumentFragment();
    nodes.forEach(node => {
      const item = document.createElement('li');
      const labelSpan = document.createElement('span');
      labelSpan.textContent = node.label;
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = Number.isFinite(node.distance) ? node.distance : '∞';
      item.append(labelSpan, badge);
      fragment.appendChild(item);
    });
    erdosList.appendChild(fragment);
  }

  addPersonForm.addEventListener('submit', event => {
    event.preventDefault();
    handleAddPerson();
  });

  addFriendshipForm.addEventListener('submit', event => {
    event.preventDefault();
    handleAddFriendship();
  });

  removePersonForm.addEventListener('submit', event => {
    event.preventDefault();
    handleRemovePerson();
  });

  async function handleAddPerson() {
    const name = personInput.value.trim();
    if (!name) return;
    try {
      const response = await fetch('/api/people', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Impossible d'ajouter cette personne.");
      }
      await refreshGraph();
      const normalized = normalizeName(payload.name || name);
      const message = payload.created
        ? `${normalized} a été ajouté(e) au graphe.`
        : `${normalized} est déjà présent(e) dans le graphe.`;
      showStatus(message, 'success');
    } catch (error) {
      showStatus(error.message, 'error');
      console.error(error);
    } finally {
      personInput.value = '';
    }
  }

  async function handleAddFriendship() {
    const sourceName = friendAInput.value.trim();
    const targetName = friendBInput.value.trim();
    if (!sourceName || !targetName) return;

    try {
      const response = await fetch('/api/friendships', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceName, targetName })
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Impossible d'ajouter ce lien.");
      }

      await refreshGraph();

      if (payload.message && payload.message.includes('existe déjà')) {
        showStatus(payload.message, 'error');
      } else {
        showStatus(
          `Lien ajouté entre ${normalizeName(sourceName)} et ${normalizeName(targetName)}.`,
          'success'
        );
      }
    } catch (error) {
      showStatus(error.message, 'error');
      console.error(error);
    } finally {
      friendAInput.value = '';
      friendBInput.value = '';
    }
  }

  async function refreshGraph() {
    try {
      const response = await fetch('/api/graph');
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Impossible de récupérer les données du graphe.');
      }
      rebuildGraph(payload.people || [], payload.friendships || []);
    } catch (error) {
      showStatus(error.message, 'error');
      console.error(error);
    }
  }

  function rebuildGraph(people, friendships) {
    graph.clear();
    graphRootNodeId = null;

    const positions = generateRadialPositions(people.length);

    people.forEach((person, index) => {
      const nodeId = toNodeId(person.id);
      const basePosition = positions[index] || randomPosition();
      const label = person.name;
      graph.addNode(nodeId, {
        label,
        color: '#2c82c9',
        size: 12,
        x: basePosition.x,
        y: basePosition.y
      });
      if (normalizeName(label).toLowerCase() === GRAPH_ROOT_NAME.toLowerCase()) {
        graphRootNodeId = nodeId;
        graph.mergeNodeAttributes(nodeId, {
          color: '#d63031',
          size: 16,
          x: 0,
          y: 0
        });
      }
    });

    friendships.forEach(({ sourceId, targetId }) => {
      const sourceNodeId = toNodeId(sourceId);
      const targetNodeId = toNodeId(targetId);
      if (!graph.hasNode(sourceNodeId) || !graph.hasNode(targetNodeId)) {
        return;
      }
      if (!graph.hasEdge(sourceNodeId, targetNodeId)) {
        graph.addEdge(sourceNodeId, targetNodeId, {
          size: 1,
          color: '#95a5a6'
        });
      }
    });

    updateNameOptions();
    computeErdosNumbers();
  }

  async function handleRemovePerson() {
    const name = removePersonInput.value.trim();
    if (!name) return;

    try {
      const response = await fetch('/api/graph');
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Impossible de récupérer les données du graphe.');
      }

      const people = payload.people || [];
      const person = people.find(p => normalizeName(p.name).toLowerCase() === normalizeName(name).toLowerCase());
      if (!person) {
        showStatus("Aucune personne trouvée avec ce nom.", 'error');
        return;
      }

      const deleteResponse = await fetch(`/api/people/${person.id}`, {
        method: 'DELETE'
      });
      const deletePayload = await deleteResponse.json();
      if (!deleteResponse.ok) {
        throw new Error(deletePayload.error || "Impossible de supprimer cette personne.");
      }

      await refreshGraph();
      showStatus(`${normalizeName(person.name)} a été supprimé(e) du graphe.`, 'success');
    } catch (error) {
      showStatus(error.message, 'error');
      console.error(error);
    } finally {
      removePersonInput.value = '';
    }
  }

  function toNodeId(personId) {
    return `person_${personId}`;
  }

  function generateRadialPositions(count) {
    if (count === 0) return [];
    const radiusStep = 40;
    const positions = [];
    let currentRadius = 80;
    let itemsOnRing = 6;
    let placed = 0;

    while (placed < count) {
      const remaining = count - placed;
      const slots = Math.min(remaining, itemsOnRing);
      for (let i = 0; i < slots; i += 1) {
        const angle = (i / slots) * Math.PI * 2;
        positions.push({
          x: Math.cos(angle) * currentRadius,
          y: Math.sin(angle) * currentRadius
        });
        placed += 1;
      }
      currentRadius += radiusStep;
      itemsOnRing += 6;
    }

    return positions;
  }

  refreshGraph();
}());
