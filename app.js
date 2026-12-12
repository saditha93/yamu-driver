(() => {
  'use strict';

  const Y = window.Yamu;
  document.body.classList.toggle('presentation', new URLSearchParams(location.search).has('presentation'));
  const app = document.getElementById('phone-app');
  const { icon, money, places, escaped } = Y;
  const initialUI = { tab: 'drive', view: 'home', notice: '', error: false, receipt: '', lastActive: '', pin: '', support: '', draft: '' };
  const ui = { ...initialUI };
  const auth = window.YamuAuth.create('driver', render);
  document.getElementById('brand').innerHTML = Y.logo('Driver');

  const button = (label, action, css = 'primary block') => '<button type="button" class="' + css + '" data-act="' + action + '">' + label + '</button>';
  const heading = (label, title, back) => '<header class="page-heading">' +
    (back ? button(icon('back', 15) + ' Back', back, 'text-button') : '') +
    '<div class="kicker">' + label + '</div><h2>' + title + '</h2></header>';

  function mapArea(person, trip, compact = false) {
    const areaPickup = { Badulla: 'badulla', Ella: 'ella', Monaragala: 'monaragala' }[person.area];
    return '<div class="map-area' + (compact ? ' small-map' : '') + '">' + Y.map(trip?.pickup || areaPickup, trip?.drop, { ...trip, driverView: true }) +
      '<div class="map-top"><span class="map-chip">' + icon('pin', 13) + ' ' + person.area + ' · Uva</span>' +
      '<span class="map-chip">' + icon('radio', 13) + (person.online ? ' Online' : ' Offline') + '</span></div>' +
      '<span class="map-credit">Illustrated demo map</span></div>';
  }

  function totals(data, person) {
    const trips = data.trips.filter((trip) => trip.status === 'completed' && trip.driverId === person.id);
    return { trips, cash: trips.reduce((sum, trip) => sum + trip.amount, 0) };
  }

  function stats(data, person) {
    const { trips, cash } = totals(data, person);
    return '<div class="dashboard-mini"><div><small>Demo cash collected</small><strong>' + money(cash) +
      '</strong></div><div><small>Completed rides</small><strong>' + trips.length + '</strong></div></div>';
  }

  function home(data, person, trip) {
    const canReceive = hasOffer(person, trip);
    return mapArea(person) + '<section class="sheet"><div class="top-line"><div><h2>Hi, ' + person.name.split(' ')[0] +
      '.</h2><p class="subline">Your driver workspace</p></div><span class="avatar">' + person.initials + '</span></div>' +
      '<div class="stack"><div class="driver-banner' + (person.online ? '' : ' off') + '"><span class="tile-icon">' +
      icon('power', 17) + '</span><div><b>' + (person.online ? 'You’re online' : 'You’re offline') + '</b><small>' +
      (person.online ? 'Available for taxi requests' : 'Go online when you’re ready to drive') + '</small></div></div>' +
      (canReceive ? button('View incoming request ' + icon('arrow', 17), 'view-offer', 'primary lime block') : '') +
      (person.approval === 'approved' ? button(person.online ? 'Go offline' : 'Go online', 'toggle', person.online ? 'secondary block' : 'primary lime block') :
        '<p class="notice">Driver access · ' + person.approval + '.</p>' + button('View verification', 'documents', 'secondary block')) +
      (person.online && !trip ? button('Load a sample request', 'sample', 'secondary block') : '') +
      (person.online && trip?.status === 'requested' && !canReceive ?
        '<p class="subline">Waiting for an offer from dispatch.</p>' : '') +
      (person.online && trip && trip.status !== 'requested' && trip.driverId !== person.id ?
        '<p class="subline">The current demo trip is being handled by another driver.</p>' : '') +
      stats(data, person) + '</div></section>';
  }

  function hasOffer(person, trip) {
    return person.online && trip?.status === 'requested' && trip.offerDriverId === person.id &&
      (!trip.offerUntil || trip.offerUntil > Date.now());
  }

  function offerScreen(person, trip) {
    return heading(trip.offerDriverId ? 'Dispatch offer' : 'Taxi request', 'Incoming ride', 'drive') +
      mapArea(person, trip, true) + '<section class="sheet"><div class="top-line">' + Y.pill('requested') + '<small>' + trip.id +
      '</small></div><div class="stack">' + (trip.offerUntil ? '<div class="info-card accent"><span class="tile-icon">' + icon('clock', 16) +
      '</span><div class="detail-grow"><strong>Offer expires in</strong></div><b data-countdown="' + trip.offerUntil + '"></b></div>' : '') +
      '<div class="ride-card"><img src="assets/taxi.svg" alt=""><span><strong>yamu.taxi</strong>' +
      '<small>' + trip.km + ' km · ' + trip.mins + ' min trip</small></span><span class="fare"><strong>' + money(trip.amount) +
      '</strong><small>Cash fare</small></span></div>' + Y.routeRows(trip.pickup, trip.drop, trip.stop) +
      (trip.note ? '<p class="notice">Pickup note · ' + escaped(trip.note) + '</p>' : '') +
      '<div class="split">' + button('Decline', 'decline', 'secondary') + button('Accept ride', 'accept', 'primary lime') +
      '</div></div></section>';
  }

  const tripHeading = {
    assigned: ['Drive to pickup', 'Meet the rider at the selected landmark.'],
    arrived: ['Verify rider PIN', 'Ask the rider for the four-digit pickup PIN.'],
    in_progress: ['Drive to drop-off', 'Mark the destination reached when the rider is ready to get out.'],
    at_dropoff: ['Collect the cash fare', 'Confirm payment to finish the trip and issue the receipt.'],
  };
  function activeScreen(person, trip) {
    const action = trip.status === 'assigned' ? button('Mark arrived ' + icon('pin', 16), 'arrive', 'primary lime block') :
      trip.status === 'arrived' ? '<form class="stack" id="pin-form"><label class="field-label">Pickup PIN' +
        '<input class="field" name="pin" type="text" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required value="' +
        escaped(ui.pin) + '" placeholder="4 digits"></label><button type="submit" class="primary lime block">Verify PIN and start</button>' +
        '<details class="demo-controls"><summary>Demo controls</summary>' + button('Show sample rider PIN', 'reveal-pin', 'text-button') + '</details></form>' :
      trip.status === 'in_progress' ? (trip.stop && !trip.stopReached ? button('Mark intermediate stop reached', 'stop', 'primary lime block') :
        button('Mark drop-off reached', 'dropoff', 'primary lime block')) :
        '<form class="stack" id="cash-form"><label class="cash-check"><input name="cash" type="checkbox" required> I collected ' +
        money(trip.amount) + ' in cash.</label><button type="submit" class="primary lime block">Complete trip</button></form>';
    return mapArea(person, trip, true) + '<section class="sheet"><div class="top-line">' + Y.pill(trip.status) + '<small>' + trip.id +
      '</small></div><div class="stack"><div><h2>' + tripHeading[trip.status][0] + '</h2><p class="subline">' + tripHeading[trip.status][1] +
      '</p></div><div class="info-card"><span class="avatar">AP</span><div class="detail-grow"><strong>' + Y.riderName +
      '</strong><small>Rider · Cash</small></div><b>' + money(trip.amount) + '</b></div>' + Y.routeRows(trip.pickup, trip.drop, trip.stop, trip.stopReached) +
      (trip.note && Y.cancellable.includes(trip.status) ? '<p class="notice">Pickup note · ' + escaped(trip.note) + '</p>' : '') +
      action + (trip.status === 'assigned' ? button(icon('navigation', 15) + ' View pickup directions', 'directions', 'secondary block') : '') +
      button(icon('phone', 15) + ' Message rider' + (trip.messages?.length ? ' · ' + trip.messages.length : ''), 'chat', 'secondary block') +
      (Y.cancellable.includes(trip.status) ? button('Release trip to dispatch', 'release', 'text-button danger') : '') + '</div></section>';
  }

  function directions(person, trip) {
    return heading(trip.id, 'Pickup directions', 'drive') + mapArea(person, { pickup: trip.pickup }, true) +
      '<section class="page-body"><div class="stack"><p class="notice">Navigation preview. Use the demo map and pickup note to continue.</p>' +
      '<div class="info-card"><span class="tile-icon">' + icon('pin', 16) + '</span><div class="detail-grow"><strong>' +
      places[trip.pickup].name + '</strong><small>' + escaped(trip.note || places[trip.pickup].detail) + '</small></div></div>' +
      button('Back to trip', 'drive') + '</div></section>';
  }

  function earnings(data, person) {
    const { trips } = totals(data, person);
    return heading('Cash trip ledger', 'Earnings') + '<section class="page-body"><div class="stack">' + stats(data, person) +
      '<div class="section-label">Completed trips</div>' +
      (trips.length ? trips.map((trip) => '<button type="button" class="info-card list-card" data-act="receipt" data-id="' + trip.id +
        '"><span class="tile-icon">' + icon('cash', 16) + '</span><span class="detail-grow"><strong>' + places[trip.drop].name +
        '</strong><small>' + trip.id + ' · ' + Y.date(trip.created) + '</small></span><b>' + money(trip.amount) + '</b></button>').join('') :
        '<div class="empty">Cash trips will appear here after completion.</div>') + '</div></section>';
  }

  function receipt(trip) {
    return heading(trip.id + ' · ' + Y.date(trip.created), 'Trip complete', 'earnings') +
      '<section class="page-body"><div class="stack"><div class="top-line">' + Y.pill('completed') + '<strong>' + money(trip.amount) +
      '</strong></div>' + Y.routeRows(trip.pickup, trip.drop, trip.stop, trip.stopReached) +
      Y.fareBreakdown(trip) + '<p class="notice">Cash collection recorded in your demo ledger.</p>' +
      button('Back to driving', 'drive', 'primary lime block') + button('View earnings', 'earnings', 'secondary block') + '</div></section>';
  }

  function account(person) {
    return heading('Driver account', 'Profile') + '<section class="page-body"><div class="stack">' +
      '<div class="info-card"><span class="avatar">' + person.initials + '</span><div class="detail-grow"><strong>' + person.name +
      '</strong><small>' + person.id + ' · ' + person.area + '</small></div>' + Y.pill(person.approval) + '</div>' +
      '<div class="info-card"><span class="tile-icon">' + icon('car', 16) + '</span><div class="detail-grow"><strong>' + person.car +
      '</strong><small>' + person.color + ' · ' + person.plate + '</small></div></div>' +
      button('Driver verification', 'documents', 'secondary block') + button('Contact dispatch', 'support', 'secondary block') +
      button('Sign out', 'sign-out', 'secondary block') +
      button('Reset demo', 'reset', 'text-button') + '</div></section>';
  }

  function documents(person) {
    const canSubmit = ['pending', 'changes needed'].includes(person.approval);
    return heading('Driver onboarding', 'Driver verification', 'account') + '<section class="page-body"><div class="stack">' +
      '<div class="top-line"><strong>' + person.name + '</strong>' + Y.pill(person.approval) + '</div>' +
      (person.reviewNote ? '<p class="notice error">' + escaped(person.reviewNote) + '</p>' : '') +
      (canSubmit ? '<form id="documents-form" class="stack"><p class="support-copy">Select the sample documents to send for dispatch review.</p>' +
        Y.documents.map((document) => '<label class="cash-check"><input name="documents" type="checkbox" value="' + document +
          '" required> ' + document + '</label>').join('') + '<button type="submit" class="primary block">Submit sample documents</button></form>' :
        '<p class="notice">' + ({ 'in review': 'Dispatch is reviewing your sample documents.', approved: 'Your demo driver is approved and can go online.',
          suspended: 'Contact dispatch to review this driver’s access.' }[person.approval]) + '</p>') + '</div></section>';
  }

  function chat(trip) {
    return heading(trip.id, 'Message rider', 'drive') + '<section class="page-body"><div class="stack">' + Y.conversation(trip) +
      '<form id="chat-form" class="stack"><label class="field-label">Message<input class="field" name="message" maxlength="120" required value="' +
      escaped(ui.draft) + '"></label><button class="primary block" type="submit">Send message</button></form></div></section>';
  }

  function support() {
    return heading('Driver support', 'Contact dispatch', 'account') +
      '<section class="page-body"><p class="support-copy">Record a demo note for dispatch. Use fictional details.</p>' +
      '<form class="stack" id="support-form"><label class="field-label">Message<textarea class="field" name="subject" rows="4" maxlength="160" required>' +
      escaped(ui.support) + '</textarea></label><button type="submit" class="primary block">Send demo note</button></form></section>';
  }

  function render(preserveScroll = false) {
    const session = auth.session();
    document.querySelector('.studio-aside [data-act="reset"]').hidden = !session;
    if (!session) {
      document.getElementById('guide-state').textContent = 'Sign in to get started';
      document.getElementById('guide-copy').textContent = 'Use Ravi to drive or Nuwan to try onboarding.';
      auth.show(app);
      return;
    }
    const data = Y.read();
    const person = Y.driver(data, session.id);
    const trip = Y.current(data);
    const assigned = trip?.driverId === person.id ? trip : null;
    if (ui.lastActive && !assigned && ui.tab === 'drive') {
      const closed = data.trips.find((item) => item.id === ui.lastActive);
      if (closed?.status === 'completed') {
        ui.view = 'receipt';
        ui.receipt = closed.id;
      } else if (closed?.status === 'cancelled') {
        ui.view = 'home';
        ui.notice = 'The rider cancelled this booking.';
      }
    }
    if (ui.lastActive !== (assigned?.id || '')) ui.pin = '';
    ui.lastActive = assigned?.id || '';
    const closedTrip = data.trips.find((item) => item.id === ui.receipt && item.driverId === person.id);
    const eligible = hasOffer(person, trip);
    const scroll = app.querySelector('.phone-scroll')?.scrollTop || 0;
    let body;
    if (ui.view === 'support') body = support();
    else if (ui.view === 'documents') body = documents(person);
    else if (ui.view === 'receipt' && closedTrip) body = receipt(closedTrip);
    else if (ui.tab === 'earnings') body = earnings(data, person);
    else if (ui.tab === 'account') body = account(person);
    else if (assigned) {
      if (ui.view === 'directions' && assigned.status === 'assigned') body = directions(person, assigned);
      else if (ui.view === 'chat') body = chat(assigned);
      else body = activeScreen(person, assigned);
    }
    else if (eligible && ui.view === 'offer') body = offerScreen(person, trip);
    else body = home(data, person, trip);

    const alert = ui.notice ? '<div class="notice' + (ui.error ? ' error' : '') + '" role="' + (ui.error ? 'alert' : 'status') + '">' +
      escaped(ui.notice) + '</div>' : '';
    app.innerHTML = '<div class="phone-scroll">' + alert + body + '</div><nav class="phone-nav" aria-label="Driver navigation">' +
      [['drive', 'car', 'Drive'], ['earnings', 'wallet', 'Earnings'], ['account', 'user', 'Account']].map(([tab, glyph, label]) =>
        '<button type="button" data-act="' + tab + '"' + (ui.tab === tab ? ' aria-current="page"' : '') + '>' +
        icon(glyph, 18) + label + '</button>').join('') + '</nav>';
    if (preserveScroll) app.querySelector('.phone-scroll').scrollTop = scroll;
    Y.refreshLive();
    document.getElementById('guide-state').textContent = assigned ? Y.statuses[assigned.status] :
      eligible ? 'Offer available' : person.online ? 'Online' : 'Offline';
    document.getElementById('guide-copy').textContent = assigned?.status === 'arrived' ?
      'Read the PIN on the rider prototype or reveal the sample PIN in the driver app.' :
      'Requests can also come from the rider prototype on the same browser and server.';
  }

  function feedback(message, error = false) {
    ui.notice = message;
    ui.error = error;
    render();
  }

  document.addEventListener('click', (event) => {
    const control = event.target.closest('[data-act]');
    const session = auth.session();
    if (!control || !session) return;
    const { act, id } = control.dataset;
    const data = Y.read();
    const person = Y.driver(data, session.id);
    const trip = Y.current(data);
    const assigned = trip?.driverId === person.id;
    ui.notice = '';
    ui.error = false;
    let error;
    switch (act) {
      case 'drive':
      case 'earnings':
      case 'account':
        Object.assign(ui, { tab: act, view: 'home', receipt: '' });
        render();
        return;
      case 'toggle':
        error = Y.availability(person.id, !person.online);
        break;
      case 'sample': {
        const area = { Badulla: 'badulla', Ella: 'ella', Monaragala: 'monaragala' }[person.area];
        ui.view = 'offer';
        error = Y.request(area, area === 'ella' ? 'bridge' : 'ella');
        if (error) ui.view = 'home';
        break;
      }
      case 'view-offer':
        ui.view = 'offer';
        render();
        return;
      case 'accept':
      case 'decline':
        if (!trip) return;
        ui.view = 'home';
        error = Y.respond(trip.id, person.id, act === 'accept');
        if (!error && act === 'decline') feedback('Offer declined. Dispatch can re-offer this trip.');
        break;
      case 'arrive':
      case 'stop':
      case 'dropoff':
        if (!assigned) return;
        error = Y.transition(trip.id, act);
        if (!error) render();
        break;
      case 'reveal-pin':
        if (assigned) feedback('Sample rider PIN ' + trip.pin);
        return;
      case 'directions':
      case 'support':
      case 'documents':
      case 'chat':
        ui.view = act;
        render();
        return;
      case 'release':
        if (!assigned || !window.confirm('Release the trip so dispatch can find a driver?')) return;
        error = Y.transition(trip.id, 'release');
        if (!error) feedback('Trip released to dispatch.');
        break;
      case 'receipt':
        ui.view = 'receipt';
        ui.receipt = id;
        render();
        return;
      case 'sign-out':
        if (assigned) {
          feedback('Finish or release your active trip before signing out.', true);
          return;
        }
        if (person.online) {
          error = Y.availability(person.id, false);
          if (error) break;
        }
        Object.assign(ui, initialUI);
        auth.signOut();
        return;
      case 'reset':
        if (!window.confirm('Reset sample trips, driver state and support cases for this demo?')) return;
        Object.assign(ui, initialUI);
        Y.reset();
        return;
      default:
        return;
    }
    if (error) feedback(error, true);
  });

  app.addEventListener('input', (event) => {
    if (event.target.name === 'pin') ui.pin = event.target.value;
    if (event.target.name === 'subject') ui.support = event.target.value;
    if (event.target.name === 'message') ui.draft = event.target.value;
  });
  app.addEventListener('submit', (event) => {
    event.preventDefault();
    const session = auth.session();
    if (!session) return;
    const driverId = session.id;
    const values = new FormData(event.target);
    const trip = Y.current(Y.read());
    ui.notice = '';
    ui.error = false;
    let error;
    if (event.target.id === 'documents-form') {
      error = Y.submitDocuments(driverId, values.getAll('documents'));
      feedback(error || 'Documents sent to dispatch.', Boolean(error));
    } else if (event.target.id === 'chat-form' && trip?.driverId === driverId) {
      error = Y.message(trip.id, 'driver', String(values.get('message')));
      if (!error) ui.draft = '';
      feedback(error || '', Boolean(error));
    } else if (event.target.id === 'support-form') {
      error = Y.addCase(values.get('subject'), trip?.driverId === driverId ? trip.id : '');
      if (!error) { ui.view = 'home'; ui.support = ''; }
      feedback(error || 'Your note was recorded in dispatch.', Boolean(error));
    } else if (trip?.driverId === driverId && event.target.id === 'pin-form') {
      error = Y.transition(trip.id, 'start', values.get('pin'));
      if (!error) { ui.pin = ''; render(); }
    } else if (trip?.driverId === driverId && event.target.id === 'cash-form') {
      error = Y.transition(trip.id, 'complete', values.has('cash') ? 'cash' : '');
      if (!error) render();
    }
    if (error && event.target.id !== 'support-form') feedback(error, true);
  });

  window.addEventListener('yamu-update', () => {
    const restoreMessage = document.activeElement?.name === 'message';
    render(true);
    if (restoreMessage) app.querySelector('[name="message"]')?.focus();
  });
  render();
})();
