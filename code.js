// code.js

// --- TRANSACTION ORCHESTRATION STATE ---
// A unique key for the premium library component to be imported upon success.
// NOTE: Replace this with your actual component key from your shared library.
const PREMIUM_COMPONENT_KEY = "4004c0fe561c28c6e26466f91667d4f9b88a9190"; 
let lastTransactionId = null; // Stores the ID of the currently pending transaction for security validation.
// ---------------------------------------


// Show the UI when the plugin starts
figma.showUI(__html__, { width: 660, height: 900 });

/**
 * Generates a simple, unique transaction ID for tracking payment sessions.
 * This ID is used to link the external checkout URL to the plugin's pending state.
 * @returns {string} A unique transaction identifier (e.g., "txn-1b7j743-f14d9").
 */
function generateTransactionId() {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `txn-${timestamp}-${random}`;
}

/**
 * Imports a component from the shared library into the current Figma file.
 * @param {string} key The component key to import.
 */
async function importComponentByKey(key) {
  try {
    // Step 1: Import the component from the library
    const componentNode = await figma.importComponentByKeyAsync(key);

    // Step 2: Create an instance
    const instance = componentNode.createInstance();

    // Step 3: Detach instance to make it a normal frame
    const detached = instance.detachInstance();

    // Step 4: Place at viewport center
    const center = figma.viewport.center;
    detached.x = center.x;
    detached.y = center.y;

    // Step 5: Add to current page
    figma.currentPage.appendChild(detached);

    // Step 6: Zoom into the inserted frame
    figma.viewport.scrollAndZoomIntoView([detached]);

    figma.notify('Your design has been imported successfully!');
  } catch (err) {
    figma.notify('Failed to import component: ' + err, { error: true });
    console.error(err);
  }
}

/**
 * Attempts to open an external URL and logs specific errors if it fails.
 * @param {string} url The clean, validated URL string.
 */
function attemptOpenExternalUrl(url) {
    if (!url || typeof url !== 'string' || !url.startsWith('http')) {
        figma.notify('Error: Invalid URL format received.', {error: true});
        console.error('URL Validation Failed:', url);
        return;
    }

    try {
        figma.openExternal(url);
        
        // **UPDATED NOTIFICATION** - Provides the URL as a fallback copy/paste option.
        figma.notify(`Attempting to open checkout page... (If the browser doesn't open, copy this URL: ${url})`, {timeout: 10000});
        
        console.log('Successfully called figma.openExternal()');
    } catch (e) {
        figma.notify('Failed to open external link. Check console for details.', {error: true});
        // Log the specific error thrown by the Figma API
        console.error('Figma API Error in openExternal:', e.message, 'Attempted URL:', url);
    }
}


// Handle messages from UI
figma.ui.onmessage = async (msg) => {
  console.log("Message from UI Received:", msg.type, msg);
  
  if (msg.type === 'import-design') {
    // 1. Handles free designs
    await importComponentByKey(msg.key);
  }
  
  else if (msg.type === 'OPEN_URL') {
    // 2. Handles premium clicks: orchestrates the transaction flow
    
    // Transaction Setup
    const transactionId = generateTransactionId();
    lastTransactionId = transactionId;
    console.log(`Starting new transaction: ${transactionId}`);

    // --- FIX APPLIED: Replaced URL object with simple string concatenation to avoid ReferenceError ---
    
    // 1. Ensure the URL has a scheme (http/https) for a valid external link
    let baseUrl = msg.url;
    if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
        baseUrl = `https://${baseUrl}`;
        console.warn(`URL scheme missing. Automatically prepending 'https://' to: ${baseUrl}`);
    }
    
    // 2. Safely append the transactionId parameter using string concatenation
    const separator = baseUrl.includes('?') ? '&' : '?';
    const urlWithId = `${baseUrl}${separator}transactionId=${transactionId}`;
    
    // ------------------------------------------------------------------------------------------------

    // Open External URL
    attemptOpenExternalUrl(urlWithId);

    // Send START_POLLING message to UI to begin client-side status checks
    figma.ui.postMessage({
      type: 'START_POLLING',
      transactionId: transactionId
    });
  }

  // --- NEW HANDLERS FOR TRANSACTION OUTCOME ---

  else if (msg.type === 'PAYMENT_SUCCESS') {
    // Final step: UI confirms payment and sends the paid ID
    const paidId = msg.paidTransactionId;

    if (paidId && paidId === lastTransactionId) {
      console.log(`Payment success confirmed for ID: ${paidId}. Importing premium content.`);
      
      // Clear the pending ID
      lastTransactionId = null; 

      // Execute the import of premium content
      await importComponentByKey(PREMIUM_COMPONENT_KEY);
    } else {
      // Security check failed: ID mismatch or missing ID
      console.error(`Security check failed: Received ID (${paidId}) does not match pending ID (${lastTransactionId}).`);
      figma.notify('Error: Transaction verification failed. Please try again.', { error: true });
    }
  }
  
  else if (msg.type === 'CANCEL_POLLING') {
    // User closed the UI or canceled the payment window
    if (lastTransactionId) {
      console.log(`Polling cancelled by user. Clearing transaction ID: ${lastTransactionId}`);
      lastTransactionId = null;
    }
  }
};
